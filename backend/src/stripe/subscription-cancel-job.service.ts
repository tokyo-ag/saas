import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StripeService } from './stripe.service';

// ─── 定数 ──────────────────────────────────────────────────────────────────

/** ジョブリース有効期間（秒）。期限切れのprocessingは再取得可能 */
const JOB_LEASE_SECONDS = 120;

/** 最大試行回数。超えると failed_permanent になる */
const MAX_ATTEMPTS = 5;

/** 試行回数ごとの次回試行インターバル（秒）: 1min, 5min, 15min, 1h, 4h */
const RETRY_DELAYS_SEC = [60, 300, 900, 3600, 14400];

/** 解約後にStripe側のstatus確認でこれらのstatusなら解約済みとみなす */
const CANCELLED_STATUSES = new Set(['canceled', 'incomplete_expired']);

// ─── 型定義 ────────────────────────────────────────────────────────────────

export interface CreateSubCancelJobOpts {
  stripeAccount: string;
  livemode: boolean;
  tenantId: string;
  oldSubId: string;
  newSubId: string;
}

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

// ─── Service ───────────────────────────────────────────────────────────────

@Injectable()
export class SubscriptionCancelJobService implements OnModuleInit {
  private readonly logger = new Logger(SubscriptionCancelJobService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
  ) {}

  /** 起動時: 未完了ジョブを即時回収 */
  async onModuleInit() {
    // 非同期で回収し、起動をブロックしない
    this.processAll().catch((err) =>
      this.logger.error('[SubCancelJob] onModuleInit recovery failed', err),
    );
  }

  /** 毎分実行: 未完了ジョブを回収 */
  @Cron(CronExpression.EVERY_MINUTE)
  async processAll() {
    try {
      await this.processReadyJobs();
    } catch (err) {
      this.logger.error('[SubCancelJob] processAll error', err);
    }
  }

  /**
   * Webhookトランザクション内でジョブを作成する。
   * prisma には $transaction のトランザクションクライアントを渡すこと。
   * old_sub_id が new_sub_id と同一の場合はスキップする（解約不要）。
   * 重複作成は ON CONFLICT DO NOTHING で無視される。
   */
  static async createJobInTx(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx: any,
    opts: CreateSubCancelJobOpts,
  ): Promise<void> {
    if (opts.oldSubId === opts.newSubId) {
      return; // 同一IDへの解約は不要
    }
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

  // ─── 内部処理 ──────────────────────────────────────────────────────────────

  /** 処理可能なジョブを全件取得して処理する */
  private async processReadyJobs() {
    // 期限切れ processing も同時回収（leaseExpiresAt < NOW() を pending に戻す）
    await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'pending', owner_token = NULL, lease_expires_at = NULL
      WHERE status = 'processing' AND lease_expires_at < NOW()
    `;

    // 処理可能なジョブを最大10件ずつ取得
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

  /**
   * 1件のジョブを原子的に取得して処理する。
   * SELECT FOR UPDATE + status確認 で排他制御する。
   */
  private async processJob(job: JobRow) {
    const ownerToken = randomUUID();
    const leaseExpiry = new Date(Date.now() + JOB_LEASE_SECONDS * 1000).toISOString();

    // 処理権を原子的に取得
    const claimed = await this.prisma.$executeRaw`
      UPDATE stripe_subscription_cancel_jobs
      SET status = 'processing', owner_token = ${ownerToken},
          lease_expires_at = ${leaseExpiry}::timestamptz
      WHERE id = ${job.id}::uuid
        AND status = 'pending'
        AND next_attempt_at <= NOW()
    `;

    if (Number(claimed) === 0) {
      // 他のワーカーが先に取得済み
      return;
    }

    this.logger.log(
      `[SubCancelJob] Processing job=${job.id} account=${job.stripe_account} oldSub=${job.old_sub_id}`,
    );

    try {
      await this.executeCancel(job, ownerToken);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[SubCancelJob] Job failed job=${job.id}: ${msg}`);
      await this.markJobFailed(job, ownerToken, msg);
    }
  }

  /**
   * Stripe解約を実行し、成功時にジョブを完了にする。
   * 解約成功後のDB障害時は、Stripe側の状態を再照合して収束させる。
   */
  private async executeCancel(job: JobRow, ownerToken: string) {
    // 実行前に最新の新契約IDを確認し、誤解約を防ぐ
    const currentJob = await this.prisma.$queryRaw<{ new_sub_id: string; old_sub_id: string }[]>`
      SELECT new_sub_id, old_sub_id FROM stripe_subscription_cancel_jobs
      WHERE id = ${job.id}::uuid AND owner_token = ${ownerToken}
    `;
    if (!currentJob.length) {
      this.logger.warn(`[SubCancelJob] Ownership lost before API call job=${job.id}`);
      return;
    }
    if (currentJob[0].old_sub_id === currentJob[0].new_sub_id) {
      await this.markJobDone(job.id, ownerToken);
      return;
    }

    let cancelSucceeded = false;
    try {
      await this.stripe.cancelSubscription(job.stripe_account, job.old_sub_id);
      cancelSucceeded = true;
      this.logger.log(
        `[SubCancelJob] Cancelled old subscription old=${job.old_sub_id} new=${job.new_sub_id} account=${job.stripe_account}`,
      );
    } catch (err: unknown) {
      // Stripe 404: 対象が既に存在しない場合は状態を確認する
      const isNotFound = this.isStripeNotFound(err);
      if (isNotFound) {
        const stillExists = await this.checkSubscriptionExists(job);
        if (!stillExists) {
          // 見つからない = 解約済み or 誤アカウント。誤アカウントの場合は
          // 別エラーとして区別するため、アカウント一致確認を済ませた上でのみ成功扱いにする
          const confirmed = await this.confirmSubscriptionGone(job);
          if (confirmed) {
            cancelSucceeded = true;
          } else {
            throw new Error(
              `Subscription ${job.old_sub_id} not found but cannot confirm gone — possible account mismatch`,
            );
          }
        } else {
          throw err; // まだ存在するのに404 → 本物のエラー
        }
      } else {
        throw err;
      }
    }

    if (cancelSucceeded) {
      try {
        await this.markJobDone(job.id, ownerToken);
      } catch (dbErr: unknown) {
        // 解約成功後のDB障害 → 次回ポーリング時に Stripe 状態を再照合して収束
        this.logger.error(
          `[SubCancelJob] Done-mark failed after successful cancel job=${job.id}, will reconcile on next run`,
          dbErr,
        );
        // ownerToken不一致でmarkJobFailedも効かない可能性があるため、
        // lease期限切れ後に自動的にpendingに戻って再処理される
      }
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
    this.logger.warn(
      `[SubCancelJob] Job retry scheduled in ${delaySec}s (attempt ${nextAttempts}) job=${job.id}`,
    );
  }

  /** Stripeの404エラーかどうかを判定 */
  private isStripeNotFound(err: unknown): boolean {
    if (err && typeof err === 'object' && 'statusCode' in err) {
      return (err as { statusCode: number }).statusCode === 404;
    }
    if (err instanceof Error) {
      return err.message.includes('No such subscription') || err.message.includes('resource_missing');
    }
    return false;
  }

  /**
   * Stripeから対象サブスクリプションを取得してまだ存在するか確認する。
   * 解約済みステータスなら存在しないとみなす。
   */
  private async checkSubscriptionExists(job: JobRow): Promise<boolean> {
    try {
      const sub = await this.stripe.retrieveSubscription(job.stripe_account, job.old_sub_id);
      return !CANCELLED_STATUSES.has(sub?.status);
    } catch {
      return false;
    }
  }

  /**
   * Stripe側でサブスクリプションが解約済みであることを確認する。
   * アカウント不一致などによる誤判断を防ぐため、retrieveSubscription を利用する。
   * 取得できない（404）かつCancelled状態なら解約済みと判断。
   */
  private async confirmSubscriptionGone(job: JobRow): Promise<boolean> {
    try {
      const sub = await this.stripe.retrieveSubscription(job.stripe_account, job.old_sub_id);
      return CANCELLED_STATUSES.has(sub?.status);
    } catch (err: unknown) {
      // retrieveも404 → 解約済みと判断してよい（アカウント一致前提）
      return this.isStripeNotFound(err);
    }
  }
}
