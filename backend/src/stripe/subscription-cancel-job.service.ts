import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StripeService } from './stripe.service';

// ─── 定数 ──────────────────────────────────────────────────────────────────

const JOB_LEASE_SECONDS = 120;
const MAX_ATTEMPTS = 5;
const RETRY_DELAYS_SEC = [60, 300, 900, 3600, 14400];
const CANCELLED_STATUSES = new Set(['canceled', 'incomplete_expired']);

// ─── 型定義 ────────────────────────────────────────────────────────────────

export interface CreateSubCancelJobOpts {
  stripeAccount: string;
  livemode: boolean;
  tenantId: string;
  oldSubId: string;
  newSubId: string;
}

/** 解約をスキップした理由（調査・管理者確認用に永続化する） */
export type SkipReason =
  | 'old_sub_still_active_in_db'  // SUB-CANCEL-13: old_sub_id が現在も有効な契約
  | 'account_mismatch'             // SUB-CANCEL-15: tenant の stripeAccountId が不一致
  | 'livemode_mismatch'            // SUB-CANCEL-15: ジョブの livemode と API キー環境が不一致
  | 'tenant_not_found'             // テナントが削除済み
  | 'sub_404_unverifiable'         // SUB-CANCEL-14: 404 だがアカウント一致を確認できない
  | 'admin_skip';                  // 管理者による手動スキップ

interface JobRow {
  id: string;
  stripe_account: string;
  livemode: boolean;
  tenant_id: string;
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
   */
  static async createJobInTx(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx: any,
    opts: CreateSubCancelJobOpts,
  ): Promise<void> {
    if (opts.oldSubId === opts.newSubId) return;
    await tx.$executeRaw`
      INSERT INTO stripe_subscription_cancel_jobs
        (id, stripe_account, livemode, tenant_id, old_sub_id, new_sub_id,
         status, attempts, next_attempt_at, created_at)
      VALUES
        (gen_random_uuid(), ${opts.stripeAccount}, ${opts.livemode},
         ${opts.tenantId}, ${opts.oldSubId}, ${opts.newSubId},
         'pending', 0, NOW(), NOW())
      ON CONFLICT (old_sub_id, stripe_account, livemode) DO NOTHING
    `;
  }

  // ─── 管理者API用メソッド ──────────────────────────────────────────────────

  /** failed_permanent / skipped ジョブの一覧を返す（管理者確認用） */
  async listFailedPermanentJobs(): Promise<FailedJobRow[]> {
    return this.prisma.$queryRaw<FailedJobRow[]>`
      SELECT id, stripe_account, livemode, tenant_id, old_sub_id, new_sub_id,
             status, attempts, last_error, skip_reason, admin_note, created_at, completed_at
      FROM stripe_subscription_cancel_jobs
      WHERE status IN ('failed_permanent', 'skipped')
      ORDER BY created_at DESC
      LIMIT 200
    `;
  }

  /**
   * 管理者によるジョブ再処理。
   * SUB-CANCEL-16: 一意制約を維持しつつ、並行再処理を防ぐ。
   * - failed_permanent または skipped のジョブのみ再処理可能
   * - 再処理前に解約対象を再検証する
   * - 監査記録（admin_note）を残す
   */
  async adminRetryJob(jobId: string, adminId: string, reason: string): Promise<{ success: boolean; message: string }> {
    // 対象ジョブの取得
    const jobs = await this.prisma.$queryRaw<JobRow[]>`
      SELECT id, stripe_account, livemode, tenant_id, old_sub_id, new_sub_id, status, attempts, owner_token
      FROM stripe_subscription_cancel_jobs
      WHERE id = ${jobId}::uuid
    `;
    if (!jobs.length) {
      return { success: false, message: 'ジョブが見つかりません' };
    }
    const job = jobs[0];
    if (job.status !== 'failed_permanent' && job.status !== 'skipped') {
      return { success: false, message: `再処理不可能なステータスです: ${job.status}` };
    }

    // 解約対象を再検証してからpendingに戻す（SUB-CANCEL-18, 19）
    const preCheck = await this.validatePreConditions(job);
    if (!preCheck.proceed) {
      const note = `Admin retry by ${adminId} at ${new Date().toISOString()} REASON=${reason} → skip: ${preCheck.skipReason}`;
      await this.prisma.$executeRaw`
        UPDATE stripe_subscription_cancel_jobs
        SET admin_note = ${note}, skip_reason = ${preCheck.skipReason ?? null}
        WHERE id = ${jobId}::uuid AND status IN ('failed_permanent', 'skipped')
      `;
      return { success: false, message: `再検証でスキップ判定: ${preCheck.skipReason}` };
    }

    // 並行再処理防止: WHERE status IN ('failed_permanent','skipped') の原子的UPDATE
    const auditNote = `Admin retry by ${adminId} at ${new Date().toISOString()} REASON=${reason}`;
    const updated = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'pending', attempts = 0, next_attempt_at = NOW(),
          last_error = NULL, skip_reason = NULL, completed_at = NULL,
          owner_token = NULL, lease_expires_at = NULL,
          admin_note = ${auditNote}
      WHERE id = ${jobId}::uuid
        AND status IN ('failed_permanent', 'skipped')
        AND owner_token IS NULL
    `;
    if (Number(updated) === 0) {
      return { success: false, message: '別の管理者が既に再処理中です（並行競合）' };
    }

    this.logger.warn(`[SubCancelJob] Admin retry: job=${jobId} by=${adminId} reason=${reason}`);
    return { success: true, message: 'ジョブをpendingに戻しました' };
  }

  // ─── 内部処理 ──────────────────────────────────────────────────────────────

  private async processReadyJobs() {
    // 期限切れ processing を pending に戻す（SUB-CANCEL-17: リース期限切れ復旧）
    await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'pending', owner_token = NULL, lease_expires_at = NULL
      WHERE status = 'processing' AND lease_expires_at < NOW()
    `;

    const jobs = await this.prisma.$queryRaw<JobRow[]>`
      SELECT id, stripe_account, livemode, tenant_id, old_sub_id, new_sub_id, status, attempts, owner_token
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
      await this.markJobFailed(job, ownerToken, msg);
    }
  }

  /**
   * SUB-CANCEL-13/14/15/17: 解約の正当性を事前検証してからStripe APIを呼ぶ。
   * 1. validatePreConditions(): tenant, account, livemode, DB上の有効契約確認
   * 2. 所有権を再確認（API呼び出し直前）
   * 3. Stripe cancel API（idempotency key: job.id）
   * 4. 404の場合: アカウント一致確認付きの confirmSubscriptionGone()
   */
  private async executeCancel(job: JobRow, ownerToken: string) {
    // ─ Step 1: 事前検証（SUB-CANCEL-13/14/15）────────────────────────────
    const preCheck = await this.validatePreConditions(job);
    if (!preCheck.proceed) {
      this.logger.warn(
        `[SubCancelJob] Skipping job=${job.id}: ${preCheck.skipReason}`,
      );
      await this.markJobSkipped(job.id, ownerToken, preCheck.skipReason!);
      return;
    }

    // ─ Step 2: 所有権再確認（API呼び出し直前, SUB-CANCEL-17）─────────────
    const owned = await this.prisma.$queryRaw<{ owner_token: string | null }[]>`
      SELECT owner_token FROM stripe_subscription_cancel_jobs
      WHERE id = ${job.id}::uuid
    `;
    if (!owned.length || owned[0].owner_token !== ownerToken) {
      this.logger.warn(`[SubCancelJob] Ownership lost before API call job=${job.id}`);
      return;
    }

    // ─ Step 3: Stripe解約API（idempotency key で重複呼び出し安全）──────────
    let cancelSucceeded = false;
    let skipReason: SkipReason | undefined;

    try {
      await this.stripe.cancelSubscription(
        job.stripe_account,
        job.old_sub_id,
        { idempotencyKey: `sub-cancel-job-${job.id}` },
      );
      cancelSucceeded = true;
      this.logger.log(
        `[SubCancelJob] Cancelled old subscription old=${job.old_sub_id} new=${job.new_sub_id} account=${job.stripe_account}`,
      );
    } catch (err: unknown) {
      if (this.isStripeNotFound(err)) {
        // 404: retrieve して解約済みを確認（SUB-CANCEL-14）
        const confirmResult = await this.confirmSubscriptionGone(job);
        if (confirmResult.confirmed) {
          cancelSucceeded = true;
        } else if (confirmResult.skipReason) {
          // アカウント不一致などの場合: スキップ（エラーではない）
          skipReason = confirmResult.skipReason;
        } else {
          throw new Error(
            `Subscription ${job.old_sub_id} not found but cannot confirm gone — ${confirmResult.reason ?? 'unknown'}`,
          );
        }
      } else {
        throw err;
      }
    }

    // ─ Step 4: 結果記録 ────────────────────────────────────────────────────
    if (skipReason) {
      await this.markJobSkipped(job.id, ownerToken, skipReason);
      return;
    }

    if (cancelSucceeded) {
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
   * - old_sub_id が現在有効な契約でないこと
   */
  private async validatePreConditions(job: JobRow): Promise<{ proceed: boolean; skipReason?: SkipReason }> {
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

    // old_sub_id が現在も有効な契約でないことを確認（SUB-CANCEL-13）
    const activeSubs = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) as count FROM member_subscriptions
      WHERE tenant_id = ${job.tenant_id}
        AND stripe_subscription_id = ${job.old_sub_id}
        AND status = 'active'
    `;
    if (Number(activeSubs[0]?.count ?? 0) > 0) {
      this.logger.warn(
        `[SubCancelJob] old_sub_id=${job.old_sub_id} is still active in DB — skipping cancel job=${job.id}`,
      );
      return { proceed: false, skipReason: 'old_sub_still_active_in_db' };
    }

    return { proceed: true };
  }

  /**
   * Stripe APIキーの環境（test/live）がジョブのlivemodeと一致するか確認する。
   * STRIPE_BILLING_SECRET_KEY が未設定の場合は環境チェックを通過させる
   * （起動障害を防ぐため）。
   */
  private checkLivemodeConsistency(jobLivemode: boolean): boolean {
    const key = process.env.STRIPE_BILLING_SECRET_KEY;
    if (!key) return true; // キー未設定は起動を妨げない（別途エラーになる）
    const keyIsLive = key.startsWith('sk_live_');
    const keyIsTest = key.startsWith('sk_test_');
    if (!keyIsLive && !keyIsTest) return true; // 判定不能の場合はチェックをスキップ
    return jobLivemode === keyIsLive;
  }

  /**
   * SUB-CANCEL-14: 404後の解約済み確認。アカウント一致を検証する。
   * - retrieve が成功して CANCELLED_STATUSES → 解約済み確定
   * - retrieve も 404 → テナントの現在アカウントと一致確認してから判断
   * - アカウント不一致 → 'account_mismatch' としてスキップ
   */
  private async confirmSubscriptionGone(
    job: JobRow,
  ): Promise<{ confirmed: boolean; skipReason?: SkipReason; reason?: string }> {
    // まず retrieve を試みる
    try {
      const sub = await this.stripe.retrieveSubscription(job.stripe_account, job.old_sub_id);
      if (CANCELLED_STATUSES.has(sub?.status)) {
        // retrieve成功 + 解約済みステータス → 確実に解約済み
        // livemode 整合性も確認（SUB-CANCEL-14）
        if (sub.livemode !== undefined && sub.livemode !== job.livemode) {
          return { confirmed: false, skipReason: 'livemode_mismatch', reason: `retrieve livemode mismatch: sub.livemode=${sub.livemode} job.livemode=${job.livemode}` };
        }
        return { confirmed: true };
      }
      // retrieve成功 + 未解約ステータス → まだ存在する（別エラー）
      return { confirmed: false, reason: `subscription exists with status=${sub?.status}` };
    } catch (retrieveErr: unknown) {
      if (!this.isStripeNotFound(retrieveErr)) {
        // 404以外のエラー → 再試行対象
        throw retrieveErr;
      }
      // retrieve も 404: アカウント一致確認で誤アカウントを区別する
      const tenants = await this.prisma.$queryRaw<{ stripe_account_id: string | null }[]>`
        SELECT stripe_account_id FROM tenants WHERE id = ${job.tenant_id}
      `;
      const currentAccount = tenants[0]?.stripe_account_id;
      if (!currentAccount) {
        // テナントが取得できない → 判定不能
        return { confirmed: false, skipReason: 'sub_404_unverifiable', reason: 'tenant not found during 404 confirmation' };
      }
      if (currentAccount !== job.stripe_account) {
        // 現在のアカウントが異なる → 誤アカウントへの問い合わせだった可能性
        return { confirmed: false, skipReason: 'account_mismatch', reason: `tenant.stripeAccountId=${currentAccount} != job.stripe_account=${job.stripe_account}` };
      }
      // 正しいアカウントで retrieve も 404 → 存在しない（解約済みまたは未作成）→ done とみなす
      return { confirmed: true };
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

  /** failed_permanent ジョブが存在する場合にWARNログで管理者に通知する */
  private async alertFailedPermanentJobs() {
    const counts = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) as count FROM stripe_subscription_cancel_jobs
      WHERE status = 'failed_permanent'
    `;
    const count = Number(counts[0]?.count ?? 0);
    if (count > 0) {
      this.logger.error(
        `[SubCancelJob] ALERT: ${count} failed_permanent job(s) require admin attention. Use GET /admin/subscription-cancel-jobs to investigate.`,
      );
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
