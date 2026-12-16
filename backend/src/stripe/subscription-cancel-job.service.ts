import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StripeService } from './stripe.service';

// ─── 定数 ──────────────────────────────────────────────────────────────────

const JOB_LEASE_SECONDS = 120;
const MAX_ATTEMPTS = 5;
const RETRY_DELAYS_SEC = [60, 300, 900, 3600, 14400];

/**
 * SUB-CANCEL-13: 解約対象として判断しない「保護対象」のDB上ステータス。
 * active / past_due / incomplete は会員がまだ利用中の可能性がある契約。
 * cancelled / incomplete_expired のみ解約対象とみなす。
 */
const PROTECTED_DB_STATUSES = new Set(['active', 'past_due', 'incomplete']);

// ─── 型定義 ────────────────────────────────────────────────────────────────

export interface CreateSubCancelJobOpts {
  stripeAccount: string;
  livemode: boolean;
  tenantId: string;
  memberId?: string;
  oldSubId: string;
  newSubId: string;
}

/** 解約をスキップ・調査保留した理由 */
export type SkipReason =
  | 'old_sub_still_protected_in_db' // SUB-CANCEL-13: old_sub_id が保護対象ステータス
  | 'cancel_lock_conflict'           // SUB-CANCEL-18: pending_cancel_job_id が他ジョブ
  | 'account_mismatch'               // SUB-CANCEL-15: tenant の stripeAccountId が不一致
  | 'livemode_mismatch'              // SUB-CANCEL-15: ジョブの livemode と API キー環境が不一致
  | 'tenant_not_found'               // テナントが削除済み
  | 'needs_investigation'            // SUB-CANCEL-14: 404 だが解約確認不能 → 管理者確認
  | 'admin_skip';                    // 管理者による手動スキップ

interface JobRow {
  id: string;
  stripe_account: string;
  livemode: boolean;
  tenant_id: string;
  member_id: string | null;
  old_sub_id: string;
  new_sub_id: string;
  status: string;
  attempts: number;
  owner_token: string | null;
}

export interface FailedJobRow {
  id: string;
  stripe_account: string;
  livemode: boolean;
  tenant_id: string;
  member_id: string | null;
  old_sub_id: string;
  new_sub_id: string;
  status: string;
  attempts: number;
  last_error: string | null;
  skip_reason: string | null;
  admin_note: string | null;
  created_at: Date;
  completed_at: Date | null;
}

// ─── Service ───────────────────────────────────────────────────────────────

@Injectable()
export class SubscriptionCancelJobService implements OnModuleInit {
  private readonly logger = new Logger(SubscriptionCancelJobService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
  ) {}

  async onModuleInit() {
    this.processAll().catch((err) =>
      this.logger.error('[SubCancelJob] onModuleInit recovery failed', err),
    );
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async processAll() {
    try {
      await this.processReadyJobs();
      await this.alertFailedPermanentJobs();
    } catch (err) {
      this.logger.error('[SubCancelJob] processAll error', err);
    }
  }

  /**
   * Webhookトランザクション内でジョブを作成する。
   * old_sub_id === new_sub_id の場合はスキップ（解約不要）。
   * ON CONFLICT DO NOTHING で重複作成を防止する。
   * SUB-CANCEL-15: memberId を記録して契約帰属を検証可能にする。
   */
  static async createJobInTx(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx: any,
    opts: CreateSubCancelJobOpts,
  ): Promise<void> {
    if (opts.oldSubId === opts.newSubId) return;
    const memberId = opts.memberId ?? null;
    await tx.$executeRaw`
      INSERT INTO stripe_subscription_cancel_jobs
        (id, stripe_account, livemode, tenant_id, member_id, old_sub_id, new_sub_id,
         status, attempts, next_attempt_at, created_at)
      VALUES
        (gen_random_uuid(), ${opts.stripeAccount}, ${opts.livemode},
         ${opts.tenantId}, ${memberId}, ${opts.oldSubId}, ${opts.newSubId},
         'pending', 0, NOW(), NOW())
      ON CONFLICT (old_sub_id, stripe_account, livemode) DO NOTHING
    `;
  }

  // ─── 管理者API用メソッド ──────────────────────────────────────────────────

  /** failed_permanent / skipped / needs_investigation ジョブの一覧を返す */
  async listFailedPermanentJobs(): Promise<FailedJobRow[]> {
    return this.prisma.$queryRaw<FailedJobRow[]>`
      SELECT id, stripe_account, livemode, tenant_id, member_id, old_sub_id, new_sub_id,
             status, attempts, last_error, skip_reason, admin_note, created_at, completed_at
      FROM stripe_subscription_cancel_jobs
      WHERE status IN ('failed_permanent', 'skipped', 'needs_investigation')
      ORDER BY created_at DESC
      LIMIT 200
    `;
  }

  /**
   * 管理者によるジョブ再処理 (SUB-CANCEL-16/21)
   * AUTH-01: operatorId は呼び出し元(Controller)がJWTから取得する。
   * 再処理前に解約対象を再検証し、解約ロックがあれば先にリセットする。
   */
  async adminRetryJob(jobId: string, operatorId: string, reason: string): Promise<{ success: boolean; message: string }> {
    const jobs = await this.prisma.$queryRaw<JobRow[]>`
      SELECT id, stripe_account, livemode, tenant_id, member_id, old_sub_id, new_sub_id, status, attempts, owner_token
      FROM stripe_subscription_cancel_jobs
      WHERE id = ${jobId}::uuid
    `;
    if (!jobs.length) {
      return { success: false, message: 'ジョブが見つかりません' };
    }
    const job = jobs[0];
    if (!['failed_permanent', 'skipped', 'needs_investigation'].includes(job.status)) {
      return { success: false, message: `再処理不可能なステータスです: ${job.status}` };
    }

    // 解約対象を再検証してからpendingに戻す
    const preCheck = await this.validatePreConditions(job, { isAdminRetry: true });
    if (!preCheck.proceed) {
      const note = `Admin retry REJECTED by ${operatorId} at ${new Date().toISOString()} REASON=${reason} → skip: ${preCheck.skipReason}`;
      await this.prisma.$executeRaw`
        UPDATE stripe_subscription_cancel_jobs
        SET admin_note = ${note}, skip_reason = ${preCheck.skipReason ?? null}
        WHERE id = ${jobId}::uuid AND status IN ('failed_permanent', 'skipped', 'needs_investigation')
      `;
      return { success: false, message: `再検証でスキップ判定: ${preCheck.skipReason}` };
    }

    const auditNote = `Admin retry by ${operatorId} at ${new Date().toISOString()} REASON=${reason}`;

    // 並行再処理防止: WHERE status IN (...) AND owner_token IS NULL の原子的UPDATE
    // 合わせて、既存の解約ロックをリセットする（再試行前提）
    await this.prisma.$executeRaw`
      UPDATE member_subscriptions
      SET pending_cancel_job_id = NULL
      WHERE pending_cancel_job_id = ${jobId}
    `;

    const updated = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'pending', attempts = 0, next_attempt_at = NOW(),
          last_error = NULL, skip_reason = NULL, completed_at = NULL,
          owner_token = NULL, lease_expires_at = NULL,
          admin_note = ${auditNote}
      WHERE id = ${jobId}::uuid
        AND status IN ('failed_permanent', 'skipped', 'needs_investigation')
        AND owner_token IS NULL
    `;
    if (Number(updated) === 0) {
      return { success: false, message: '別の管理者が既に再処理中です（並行競合）' };
    }

    this.logger.warn(`[SubCancelJob] Admin retry: job=${jobId} by=${operatorId} reason=${reason}`);
    return { success: true, message: 'ジョブをpendingに戻しました' };
  }

  // ─── 内部処理 ──────────────────────────────────────────────────────────────

  private async processReadyJobs() {
    // 期限切れ processing を pending に戻す（リース期限切れ復旧）
    // SUB-CANCEL-18: リース切れで処理権を失ったジョブの解約ロックも解除する
    const expiredProcessing = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'pending', owner_token = NULL, lease_expires_at = NULL
      WHERE status = 'processing' AND lease_expires_at < NOW()
      RETURNING id
    `;
    for (const { id } of expiredProcessing) {
      await this.prisma.$executeRaw`
        UPDATE member_subscriptions SET pending_cancel_job_id = NULL
        WHERE pending_cancel_job_id = ${id}
      `;
    }

    // SUB-CANCEL-17 根本修正: 期限切れ cancelling ジョブは盲目的にpendingへ戻さない。
    // cancelling = Stripe API呼び出し中または呼び出し直前にリース切れ。
    // Stripe retrieveで解約済みを確認できた場合はdoneへ遷移し、重複API呼び出しを防ぐ。
    // 外部API呼び出しとDB更新の非原子性に対する根本的な安全設計。
    const expiredCancelling = await this.prisma.$queryRaw<{
      id: string; stripe_account: string; old_sub_id: string; livemode: boolean;
    }[]>`
      SELECT id, stripe_account, old_sub_id, livemode
      FROM stripe_subscription_cancel_jobs
      WHERE status = 'cancelling' AND lease_expires_at < NOW()
    `;
    for (const job of expiredCancelling) {
      await this.recoverExpiredCancellingJob(job);
    }

    const jobs = await this.prisma.$queryRaw<JobRow[]>`
      SELECT id, stripe_account, livemode, tenant_id, member_id, old_sub_id, new_sub_id, status, attempts, owner_token
      FROM stripe_subscription_cancel_jobs
      WHERE status = 'pending'
        AND next_attempt_at <= NOW()
      ORDER BY next_attempt_at ASC
      LIMIT 10
    `;

    for (const job of jobs) {
      await this.processJob(job);
    }
  }

  /**
   * SUB-CANCEL-17 根本修正: cancelling状態でリース切れのジョブを安全に復旧する。
   *
   * cancelling = Stripe API呼び出しへのコミット済み状態。
   * リース切れ時点でAPIが送信済み・送信中・未送信のいずれかが不明。
   * Stripe retrieveで現在の解約状態を確認し:
   *   - 解約済み   → done に直接遷移（重複API呼び出しを防ぐ）
   *   - 未解約     → pending に戻して再試行
   *   - 404        → needs_investigation（二重404：解約確認不能）
   *   - Stripe障害 → pending に戻して再試行
   */
  private async recoverExpiredCancellingJob(job: {
    id: string; stripe_account: string; old_sub_id: string; livemode: boolean;
  }): Promise<void> {
    this.logger.warn(
      `[SubCancelJob] Recovering expired cancelling job=${job.id} oldSub=${job.old_sub_id} — verifying via Stripe retrieve`,
    );
    try {
      const sub = await this.stripe.retrieveSubscription(job.stripe_account, job.old_sub_id);
      if (sub?.status === 'canceled' || sub?.status === 'incomplete_expired') {
        // Stripe側で解約済み確認 → 新規API呼び出し不要、doneに遷移
        this.logger.log(
          `[SubCancelJob] Expired cancelling: sub=${job.old_sub_id} confirmed cancelled via retrieve → marking done job=${job.id}`,
        );
        await this.prisma.$executeRaw`
          UPDATE stripe_subscription_cancel_jobs
          SET status = 'done', completed_at = NOW(), owner_token = NULL, lease_expires_at = NULL
          WHERE id = ${job.id}::uuid AND status = 'cancelling'
        `;
        await this.releaseSubLock(job.id, null);
      } else {
        // まだ解約されていない → pending に戻して再試行
        this.logger.warn(
          `[SubCancelJob] Expired cancelling: sub=${job.old_sub_id} status=${sub?.status} not cancelled → resetting to pending job=${job.id}`,
        );
        await this.prisma.$executeRaw`
          UPDATE stripe_subscription_cancel_jobs
          SET status = 'pending', owner_token = NULL, lease_expires_at = NULL
          WHERE id = ${job.id}::uuid AND status = 'cancelling'
        `;
        await this.releaseSubLock(job.id, null);
      }
    } catch (err: unknown) {
      if (this.isStripeNotFound(err)) {
        // retrieve 404 → 解約確認不能（cancel APIが404で始まり retrieve も404）
        this.logger.error(
          `[SubCancelJob] Expired cancelling: retrieve 404 for sub=${job.old_sub_id} — needs investigation job=${job.id}`,
        );
        await this.prisma.$executeRaw`
          UPDATE stripe_subscription_cancel_jobs
          SET status = 'needs_investigation', owner_token = NULL, lease_expires_at = NULL,
              last_error = 'cancelling expired: retrieve returned 404, cancellation state unverifiable'
          WHERE id = ${job.id}::uuid AND status = 'cancelling'
        `;
        await this.releaseSubLock(job.id, null);
      } else {
        // Stripeネットワーク障害等 → pending に戻して再試行
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.error(
          `[SubCancelJob] Expired cancelling: retrieve failed for sub=${job.old_sub_id}, resetting to pending job=${job.id}: ${msg}`,
        );
        await this.prisma.$executeRaw`
          UPDATE stripe_subscription_cancel_jobs
          SET status = 'pending', owner_token = NULL, lease_expires_at = NULL
          WHERE id = ${job.id}::uuid AND status = 'cancelling'
        `;
        await this.releaseSubLock(job.id, null);
      }
    }
  }

  private async processJob(job: JobRow) {
    const ownerToken = randomUUID();
    const leaseExpiry = new Date(Date.now() + JOB_LEASE_SECONDS * 1000).toISOString();

    const claimed = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'processing', owner_token = ${ownerToken},
          lease_expires_at = ${leaseExpiry}::timestamptz
      WHERE id = ${job.id}::uuid
        AND status = 'pending'
        AND next_attempt_at <= NOW()
    `;

    if (Number(claimed) === 0) return; // 他ワーカーが先に取得

    this.logger.log(`[SubCancelJob] Processing job=${job.id} account=${job.stripe_account} oldSub=${job.old_sub_id}`);

    try {
      await this.executeCancel(job, ownerToken);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[SubCancelJob] Job failed job=${job.id}: ${msg}`);
      // 解約ロックを解放してからfailed状態に移行
      await this.releaseSubLock(job.id, ownerToken);
      await this.markJobFailed(job, ownerToken, msg);
    }
  }

  /**
   * 解約処理のメインフロー。
   * SUB-CANCEL-18 TOCTOU対策: job claim後にmember_subscriptionsへ解約ロックを設定し、
   * Stripe API呼び出し前後で保護対象ステータスへの復元を防ぐ。
   */
  private async executeCancel(job: JobRow, ownerToken: string) {
    // ─ Step 1: 事前検証 ───────────────────────────────────────────────────
    const preCheck = await this.validatePreConditions(job);
    if (!preCheck.proceed) {
      this.logger.warn(`[SubCancelJob] Skipping job=${job.id}: ${preCheck.skipReason}`);
      await this.markJobSkipped(job.id, ownerToken, preCheck.skipReason!);
      return;
    }

    // ─ Step 2: 解約ロック取得（SUB-CANCEL-18 TOCTOU対策）────────────────
    // member_subscriptions の pending_cancel_job_id を原子的に設定する。
    // 'blocked'  → 保護対象ステータス: Stripe API を呼ばずスキップ
    // 'no_row'   → DBに行なし（新サブへ移行済み等）: Stripe側はまだ解約要の可能性があるので続行
    // 'acquired' → ロック取得成功: 続行
    const lockResult = await this.acquireSubLock(job);
    if (lockResult === 'blocked') {
      this.logger.warn(`[SubCancelJob] Sub is protected in DB, skipping job=${job.id} oldSub=${job.old_sub_id}`);
      await this.markJobSkipped(job.id, ownerToken, 'old_sub_still_protected_in_db');
      return;
    }
    if (lockResult === 'no_row') {
      this.logger.log(`[SubCancelJob] No matching DB row for oldSub=${job.old_sub_id} — proceeding with Stripe-only cancel job=${job.id}`);
    }

    // ─ Step 3: Stripe API呼び出しへの原子的コミット（SUB-CANCEL-17）──────
    // processing → cancelling へ原子的に遷移させる。
    // リース失効または所有権喪失なら遷移は0行で失敗 → Stripe API を呼ばない。
    // 旧ワーカーはリース期限切れにより lease_expires_at > NOW() が偽となり除外される。
    // 単なる「チェック追加」ではなく「状態遷移によるコミット」であり、
    // cancelling 状態はWebhook側の解約意図チェック(stripe_subscription_cancel_jobs)に反映される。
    const committed = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'cancelling'
      WHERE id = ${job.id}::uuid
        AND owner_token = ${ownerToken}
        AND status = 'processing'
        AND lease_expires_at > NOW()
    `;
    if (Number(committed) === 0) {
      this.logger.warn(`[SubCancelJob] Ownership lost or lease expired before API call job=${job.id}`);
      if (lockResult === 'acquired') await this.releaseSubLock(job.id, null);
      return;
    }

    // ─ Step 4: Stripe解約API ────────────────────────────────────────────
    // SUB-CANCEL-17: Stripe subscriptions.cancel は POST /v1/subscriptions/:id/cancel。
    // idempotencyKey は重複呼び出しの安全な収束に使うが、"一回限り保証"ではない。
    // 結果不明の場合は retrieve で確認するため、idempotencyKey だけに依存しない。
    let cancelResult: 'success' | 'needs_investigation' | 'skip';
    let skipReason: SkipReason | undefined;

    try {
      await this.stripe.cancelSubscription(
        job.stripe_account,
        job.old_sub_id,
        { idempotencyKey: `sub-cancel-job-${job.id}` },
      );
      cancelResult = 'success';
      this.logger.log(
        `[SubCancelJob] Cancelled old subscription old=${job.old_sub_id} new=${job.new_sub_id} account=${job.stripe_account}`,
      );
    } catch (err: unknown) {
      if (this.isStripeNotFound(err)) {
        // SUB-CANCEL-14: 404 → retrieve で canceled ステータスを確認
        const confirmResult = await this.confirmCanceled(job);
        if (confirmResult.confirmed) {
          cancelResult = 'success';
        } else if (confirmResult.skipReason) {
          cancelResult = 'skip';
          skipReason = confirmResult.skipReason;
        } else {
          // 404だが解約確認不能 → 管理者確認
          cancelResult = 'needs_investigation';
          this.logger.error(
            `[SubCancelJob] 404 but cannot confirm canceled — needs investigation job=${job.id} oldSub=${job.old_sub_id} reason=${confirmResult.reason}`,
          );
        }
      } else {
        // 解約ロックを解放してからエラーを再throw
        await this.releaseSubLock(job.id, ownerToken);
        throw err;
      }
    }

    // ─ Step 5: 解約ロック解除 ─────────────────────────────────────────────
    // 解約完了/スキップ/要調査のいずれでも解除する
    await this.releaseSubLock(job.id, ownerToken);

    // ─ Step 6: 結果記録 ───────────────────────────────────────────────────
    if (cancelResult === 'needs_investigation') {
      await this.markJobNeedsInvestigation(job.id, ownerToken, 'Subscription 404 but cancellation unverifiable');
      return;
    }
    if (cancelResult === 'skip' && skipReason) {
      await this.markJobSkipped(job.id, ownerToken, skipReason);
      return;
    }
    if (cancelResult === 'success') {
      try {
        await this.markJobDone(job.id, ownerToken);
      } catch (dbErr: unknown) {
        this.logger.error(
          `[SubCancelJob] Done-mark failed after successful cancel job=${job.id}, will reconcile on next run`,
          dbErr,
        );
        // lease期限切れ後にpendingに戻って再処理 → retrieveで解約済み確認 → done
      }
    }
  }

  /**
   * SUB-CANCEL-13/15: 事前検証
   * - テナントとStripe Accountの一致
   * - livemode の一致
   * - old_sub_id が保護対象ステータスでないこと（active, past_due, incomplete）
   */
  private async validatePreConditions(
    job: JobRow,
    opts: { isAdminRetry?: boolean } = {},
  ): Promise<{ proceed: boolean; skipReason?: SkipReason }> {
    // テナント確認 + Account一致検証（SUB-CANCEL-15/19）
    const tenants = await this.prisma.$queryRaw<{ stripe_account_id: string | null }[]>`
      SELECT stripe_account_id FROM tenants WHERE id = ${job.tenant_id} AND deleted_at IS NULL
    `;
    if (!tenants.length) {
      return { proceed: false, skipReason: 'tenant_not_found' };
    }
    if (tenants[0].stripe_account_id !== job.stripe_account) {
      this.logger.error(
        `[SubCancelJob] Account mismatch: job.stripe_account=${job.stripe_account} tenant.stripeAccountId=${tenants[0].stripe_account_id} job=${job.id}`,
      );
      return { proceed: false, skipReason: 'account_mismatch' };
    }

    // livemode一致検証（SUB-CANCEL-15）
    const keyModeOk = this.checkLivemodeConsistency(job.livemode);
    if (!keyModeOk) {
      this.logger.error(
        `[SubCancelJob] Livemode mismatch: job.livemode=${job.livemode} API key env mismatch job=${job.id}`,
      );
      return { proceed: false, skipReason: 'livemode_mismatch' };
    }

    // SUB-CANCEL-13: old_sub_id が保護対象ステータスでないことを確認
    // (active, past_due, incomplete は解約しない)
    const protectedSubs = await this.prisma.$queryRaw<{ status: string }[]>`
      SELECT status FROM member_subscriptions
      WHERE tenant_id = ${job.tenant_id}
        AND stripe_subscription_id = ${job.old_sub_id}
      LIMIT 1
    `;
    if (protectedSubs.length > 0 && PROTECTED_DB_STATUSES.has(protectedSubs[0].status)) {
      this.logger.warn(
        `[SubCancelJob] old_sub_id=${job.old_sub_id} has protected status=${protectedSubs[0].status} — skipping cancel job=${job.id}`,
      );
      return { proceed: false, skipReason: 'old_sub_still_protected_in_db' };
    }

    // SUB-CANCEL-18: 管理者再試行時は既存の解約ロックを無視する（Controllerがロックをリセット済み）
    if (!opts.isAdminRetry) {
      const lockConflict = await this.prisma.$queryRaw<{ pending_cancel_job_id: string | null }[]>`
        SELECT pending_cancel_job_id FROM member_subscriptions
        WHERE stripe_subscription_id = ${job.old_sub_id}
          AND tenant_id = ${job.tenant_id}
          AND pending_cancel_job_id IS NOT NULL
          AND pending_cancel_job_id != ${job.id}
        LIMIT 1
      `;
      if (lockConflict.length > 0) {
        this.logger.warn(
          `[SubCancelJob] Cancel lock conflict: other job=${lockConflict[0].pending_cancel_job_id} owns the lock job=${job.id}`,
        );
        return { proceed: false, skipReason: 'cancel_lock_conflict' };
      }
    }

    return { proceed: true };
  }

  /**
   * SUB-CANCEL-18 TOCTOU: member_subscriptions に解約ロックを設定する。
   * 'blocked': 保護対象ステータス（解約しない）
   * 'acquired': ロック取得成功（解約実行）
   * 'no_row': DBに行なし（stripeSubscriptionIdが変わった等）→ Stripe側のみ解約
   *
   * SUB-CANCEL-13.4: 'no_row'の場合でも解約を試みる。
   * StripeにはまだoldSubが残っている可能性があり、DBの行変化と独立して処理すべき。
   */
  private async acquireSubLock(job: JobRow): Promise<'acquired' | 'blocked' | 'no_row'> {
    const protectedStatuses = Array.from(PROTECTED_DB_STATUSES);
    const updated = await this.prisma.$executeRaw`
      UPDATE member_subscriptions
      SET pending_cancel_job_id = ${job.id}
      WHERE tenant_id = ${job.tenant_id}
        AND stripe_subscription_id = ${job.old_sub_id}
        AND status NOT IN (${protectedStatuses[0]}, ${protectedStatuses[1]}, ${protectedStatuses[2]})
        AND (pending_cancel_job_id IS NULL OR pending_cancel_job_id = ${job.id})
    `;
    if (Number(updated) > 0) return 'acquired';

    // ロック取得失敗の原因を判定する
    const rows = await this.prisma.$queryRaw<{ status: string }[]>`
      SELECT status FROM member_subscriptions
      WHERE tenant_id = ${job.tenant_id}
        AND stripe_subscription_id = ${job.old_sub_id}
      LIMIT 1
    `;
    if (rows.length === 0) return 'no_row';
    // 行はあるが保護対象ステータス or 他ジョブのロック
    return 'blocked';
  }

  /**
   * 解約ロックを解除する。
   * ownerToken != null: EXISTS サブクエリで所有権確認付き解除。
   *   リース切れ後に Worker A が Worker B のロックを誤解除するのを防ぐ。
   *   stripe_subscription_cancel_jobs.owner_token が一致しない場合は UPDATE 0 rows。
   * ownerToken = null: 無条件解除（管理者リセット / タイムアウト復旧用）。
   */
  private async releaseSubLock(jobId: string, ownerToken: string | null): Promise<void> {
    if (ownerToken !== null) {
      await this.prisma.$executeRaw`
        UPDATE member_subscriptions
        SET pending_cancel_job_id = NULL
        WHERE pending_cancel_job_id = ${jobId}
          AND EXISTS (
            SELECT 1 FROM stripe_subscription_cancel_jobs
            WHERE id = ${jobId}::uuid AND owner_token = ${ownerToken}
          )
      `;
    } else {
      await this.prisma.$executeRaw`
        UPDATE member_subscriptions
        SET pending_cancel_job_id = NULL
        WHERE pending_cancel_job_id = ${jobId}
      `;
    }
  }

  /**
   * Stripe APIキーの環境（test/live）がジョブのlivemodeと一致するか確認する。
   * STRIPE_BILLING_SECRET_KEY が未設定/判定不能の場合はチェックをスキップ
   * （起動障害を防ぐため）。
   */
  private checkLivemodeConsistency(jobLivemode: boolean): boolean {
    const key = process.env.STRIPE_CONNECT_SECRET_KEY;
    if (!key) return true;
    const keyIsLive = key.startsWith('sk_live_');
    const keyIsTest = key.startsWith('sk_test_');
    if (!keyIsLive && !keyIsTest) return true;
    return jobLivemode === keyIsLive;
  }

  /**
   * SUB-CANCEL-14: Stripe 404 後の解約確認。
   * retrieve で canceled ステータスを確認した場合のみ confirmed=true。
   * 404 (retrieve) だけでは confirmed にしない。
   */
  private async confirmCanceled(
    job: JobRow,
  ): Promise<{ confirmed: boolean; skipReason?: SkipReason; reason?: string }> {
    try {
      const sub = await this.stripe.retrieveSubscription(job.stripe_account, job.old_sub_id);
      if (sub?.status === 'canceled' || sub?.status === 'incomplete_expired') {
        // retrieve で canceled ステータスを確認 → 確実に解約済み
        if (sub.livemode !== undefined && sub.livemode !== job.livemode) {
          return { confirmed: false, skipReason: 'livemode_mismatch', reason: `retrieve livemode mismatch: sub.livemode=${sub.livemode}` };
        }
        return { confirmed: true };
      }
      // retrieve 成功 + 未解約ステータス → まだ存在する
      return { confirmed: false, reason: `subscription exists with status=${sub?.status}` };
    } catch (retrieveErr: unknown) {
      if (!this.isStripeNotFound(retrieveErr)) {
        throw retrieveErr;
      }
      // SUB-CANCEL-14: cancel API も retrieve API も 404 → 解約確認不能
      // 誤アカウントか、正規アカウントで本当に存在しないかを区別できないため、
      // 管理者確認対象（needs_investigation）とする。
      this.logger.error(
        `[SubCancelJob] Both cancel and retrieve returned 404 — cannot confirm cancellation job=${job.id} oldSub=${job.old_sub_id} account=${job.stripe_account}`,
      );
      return { confirmed: false, reason: 'both cancel API and retrieve API returned 404 — unverifiable' };
    }
  }

  private async markJobDone(jobId: string, ownerToken: string) {
    const updated = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'done', completed_at = NOW(), owner_token = NULL, lease_expires_at = NULL
      WHERE id = ${jobId}::uuid AND owner_token = ${ownerToken}
    `;
    if (Number(updated) === 0) {
      this.logger.warn(`[SubCancelJob] markJobDone 0 rows — ownership lost? job=${jobId}`);
    }
  }

  private async markJobSkipped(jobId: string, ownerToken: string, skipReason: SkipReason) {
    const updated = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'skipped', completed_at = NOW(), owner_token = NULL, lease_expires_at = NULL,
          skip_reason = ${skipReason}
      WHERE id = ${jobId}::uuid AND owner_token = ${ownerToken}
    `;
    if (Number(updated) === 0) {
      this.logger.warn(`[SubCancelJob] markJobSkipped 0 rows — ownership lost? job=${jobId}`);
    }
  }

  private async markJobNeedsInvestigation(jobId: string, ownerToken: string, reason: string) {
    const updated = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'needs_investigation', completed_at = NOW(), owner_token = NULL, lease_expires_at = NULL,
          last_error = ${reason}, skip_reason = 'needs_investigation'
      WHERE id = ${jobId}::uuid AND owner_token = ${ownerToken}
    `;
    if (Number(updated) === 0) {
      this.logger.warn(`[SubCancelJob] markJobNeedsInvestigation 0 rows — ownership lost? job=${jobId}`);
    }
  }

  private async markJobFailed(job: JobRow, ownerToken: string, errorMessage: string) {
    const nextAttempts = job.attempts + 1;
    if (nextAttempts >= MAX_ATTEMPTS) {
      await this.prisma.$executeRaw`
        UPDATE stripe_subscription_cancel_jobs
        SET status = 'failed_permanent', attempts = ${nextAttempts},
            last_error = ${errorMessage}, owner_token = NULL, lease_expires_at = NULL,
            completed_at = NOW()
        WHERE id = ${job.id}::uuid AND owner_token = ${ownerToken}
      `;
      this.logger.error(
        `[SubCancelJob] Job permanently failed after ${nextAttempts} attempts job=${job.id} error=${errorMessage}`,
      );
      return;
    }
    const delaySec = RETRY_DELAYS_SEC[nextAttempts - 1] ?? RETRY_DELAYS_SEC[RETRY_DELAYS_SEC.length - 1];
    await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'pending', attempts = ${nextAttempts},
          last_error = ${errorMessage}, owner_token = NULL, lease_expires_at = NULL,
          next_attempt_at = NOW() + (${delaySec}::text || ' seconds')::interval
      WHERE id = ${job.id}::uuid AND owner_token = ${ownerToken}
    `;
  }

  /** failed_permanent / needs_investigation ジョブが存在する場合にERRORログで通知する */
  private async alertFailedPermanentJobs() {
    const counts = await this.prisma.$queryRaw<{ status: string; count: bigint }[]>`
      SELECT status, COUNT(*) as count FROM stripe_subscription_cancel_jobs
      WHERE status IN ('failed_permanent', 'needs_investigation')
      GROUP BY status
    `;
    for (const row of counts) {
      if (Number(row.count) > 0) {
        this.logger.error(
          `[SubCancelJob] ALERT: ${row.count} ${row.status} job(s) require admin attention. Use GET /admin/subscription-cancel-jobs`,
        );
      }
    }
  }

  private isStripeNotFound(err: unknown): boolean {
    if (err && typeof err === 'object' && 'statusCode' in err) {
      return (err as { statusCode: number }).statusCode === 404;
    }
    if (err instanceof Error) {
      return err.message.includes('No such subscription') || err.message.includes('resource_missing');
    }
    return false;
  }
}
