import {
  Controller,
  Post,
  Param,
  Headers,
  Req,
  HttpCode,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import { randomUUID } from 'crypto';
import Stripe from 'stripe';
import { Plan, ReservationStatus } from '@prisma/client';
import { StripeService } from './stripe.service';
import { SubscriptionCancelJobService } from './subscription-cancel-job.service';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';

type StripeEvent = ReturnType<StripeService['constructEvent']>;

// ─── Webhook Idempotency helper ──────────────────────────────────────────────

type WebhookAccountKey = string; // 'platform' | 'acct_...' | 'tenant:{tenantId}'

/** Webhookのリース有効期間（秒）。この時間が経過したprocessingは再取得可能になる */
const WEBHOOK_LEASE_SECONDS = 300;

/**
 * tryClaimWebhookEvent の戻り値。
 * - claimed: このプロセスが処理権を取得した。ownerTokenを保持して処理を続行する
 * - done: 既に他のプロセスが正常に完了している。200を返してよい
 * - active: 他のプロセスがリース内で処理中。503を返してStripeに再送させる
 * - db_error: DB障害で状態を確認できない。503を返してStripeに再送させる
 */
type ClaimResult =
  | { status: 'claimed'; ownerToken: string }
  | { status: 'done' }
  | { status: 'active' }
  | { status: 'db_error'; error: unknown };

/**
 * 処理権を失ったプロセスがトランザクション内で検出されたときにスローされる。
 * markEventFailed を呼ばず、503 を返してStripeに再送させる。
 */
class OwnershipLostError extends Error {
  constructor() {
    super('Webhook ownership lost — lease expired or superseded');
    this.name = 'OwnershipLostError';
  }
}

/**
 * Session IDが未保存の状態でWebhookが到着した場合にスローされる。
 * markEventFailed を呼んでStripeに再送させる（正常な決済を永久未確定にしない）。
 */
class SessionIdPendingError extends Error {
  constructor() {
    super('Checkout session not yet stored — will retry on redelivery');
    this.name = 'SessionIdPendingError';
  }
}

/**
 * Stripe Webhook Eventの処理権を原子的に取得する（所有権トークン＋リース方式）。
 *
 * 以下の条件を原子的なUPSERTで実現する:
 * - 新規イベント: INSERT → 処理権取得
 * - failed状態: DO UPDATE WHERE status='failed' → 安全に再取得
 * - 期限切れprocessing: DO UPDATE WHERE lease_expires_at < NOW() → 再取得して復旧
 * - active processing: DO UPDATE WHERE条件が偽 → RETURNINGなし → 取得失敗
 * - done: DO UPDATE WHERE条件が偽 → RETURNINGなし → 取得失敗
 *
 * ownerTokenはmakeOwnershipTransactionのFOR UPDATEロックに含まれるため、
 * リースを失ったプロセスは業務データを更新できない。
 */
async function tryClaimWebhookEvent(
  prisma: PrismaService,
  eventId: string,
  accountKey: WebhookAccountKey,
  livemode: boolean,
  eventType: string,
): Promise<ClaimResult> {
  const ownerToken = randomUUID();

  try {
    const rows = await prisma.$queryRaw<{ owner_token: string }[]>`
      INSERT INTO stripe_webhook_events
        (id, stripe_account, livemode, event_type, status, owner_token, lease_expires_at, created_at)
      VALUES
        (${eventId}, ${accountKey}, ${livemode}, ${eventType},
         'processing', ${ownerToken},
         NOW() + (${WEBHOOK_LEASE_SECONDS}::text || ' seconds')::interval,
         NOW())
      ON CONFLICT (id, stripe_account, livemode) DO UPDATE
        SET status           = 'processing',
            owner_token      = EXCLUDED.owner_token,
            lease_expires_at = EXCLUDED.lease_expires_at,
            error_message    = NULL
        WHERE stripe_webhook_events.status = 'failed'
           OR (stripe_webhook_events.status = 'processing'
               AND stripe_webhook_events.lease_expires_at < NOW())
      RETURNING owner_token
    `;

    // RETURNINGに行が返ってきた = UPSERTが成功し、自分のownerTokenが書き込まれた
    if (rows.length > 0) {
      return { status: 'claimed', ownerToken };
    }

    // 取得失敗 — done か active かを判断する（livemode含む3-part PKで検索）
    const rows2 = await prisma.$queryRaw<{ status: string }[]>`
      SELECT status FROM stripe_webhook_events
      WHERE id = ${eventId} AND stripe_account = ${accountKey} AND livemode = ${livemode}
    `;
    if (rows2[0]?.status === 'done') {
      return { status: 'done' };
    }
    // 'processing'（リース内）または状態不明
    return { status: 'active' };
  } catch (err) {
    // DB障害。状態を確認できないため db_error を返す。
    // 呼び出し元は503を返してStripeに再送させること（200を返してはいけない）
    return { status: 'db_error', error: err };
  }
}

/**
 * 自分のownerTokenを条件に失敗を記録する。
 * failed状態のイベントはStripe再送時に再取得可能になる。
 */
async function markEventFailed(
  prisma: PrismaService,
  eventId: string,
  accountKey: WebhookAccountKey,
  ownerToken: string,
  errorMessage: string,
): Promise<void> {
  await prisma.$executeRaw`
    UPDATE stripe_webhook_events
    SET status = 'failed', processed_at = NOW(), error_message = ${errorMessage}
    WHERE id = ${eventId}
      AND stripe_account = ${accountKey}
      AND owner_token = ${ownerToken}
      AND status = 'processing'
  `;
}

// ─── Payment verification helper ─────────────────────────────────────────────

interface CheckoutSessionPayload {
  id: string;
  mode?: string | null;
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string> | null;
  payment_intent?: string | null;
  livemode?: boolean;
}

type MismatchReason =
  | 'session_id_mismatch'
  | 'amount_mismatch'
  | 'amount_total_null'
  | 'expected_amount_null'
  | 'currency_not_jpy'
  | 'payment_status_not_paid'
  | 'livemode_mismatch'
  | 'tenant_id_mismatch'
  | 'reservation_not_found'
  | 'reservation_cancelled';

interface VerifyResult {
  mismatch: MismatchReason | null;
  /** 予約時点の期待金額（dispute記録に使用）*/
  expectedAmount: number | null;
}

/**
 * Checkout Session の照合検証。
 * - stripeCheckoutSessionId が null の場合（Webhook/Session保存の競合）: Session IDチェックをスキップするが
 *   金額検証は必須。正常な決済を永久未確定にしないため、金額一致で確定を許可する。
 * - finalPrice / amount_total が null の場合: 照合不能として mismatch を返す（null バイパス禁止）。
 * 照合失敗時は mismatch 理由、成功時は mismatch: null を返す。
 * prisma には PrismaService またはトランザクションクライアントを渡す。
 */
async function verifyCheckoutSession(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  prisma: any,
  reservationId: string,
  tenantId: string,
  session: CheckoutSessionPayload,
  eventLivemode: boolean,
): Promise<VerifyResult> {
  if (session.payment_status !== 'paid') {
    return { mismatch: 'payment_status_not_paid', expectedAmount: null };
  }

  if (session.currency && session.currency.toLowerCase() !== 'jpy') {
    return { mismatch: 'currency_not_jpy', expectedAmount: null };
  }

  if (session.livemode !== undefined && session.livemode !== eventLivemode) {
    return { mismatch: 'livemode_mismatch', expectedAmount: null };
  }

  // metadata.tenantId が存在し tenantId と一致しない場合は不一致
  if (session.metadata?.tenantId && session.metadata.tenantId !== tenantId) {
    return { mismatch: 'tenant_id_mismatch', expectedAmount: null };
  }

  const reservation = await prisma.reservation.findFirst({
    where: { id: reservationId, tenantId },
    select: {
      id: true,
      stripeCheckoutSessionId: true,
      finalPrice: true,
      status: true,
    },
  });

  if (!reservation) {
    return { mismatch: 'reservation_not_found', expectedAmount: null };
  }

  if (reservation.status === 'cancelled') {
    return { mismatch: 'reservation_cancelled', expectedAmount: reservation.finalPrice as number | null };
  }

  const expectedAmount = reservation.finalPrice as number | null;

  // Session ID 照合:
  // stripeCheckoutSessionId が null の場合は Webhook がCheckout Session保存前に到着した競合状態。
  // SessionIdPendingError をスローして呼び出し側で 503 を返し Stripe に再送させる。
  // Session 保存後の再送で正常確定する（正常決済を永久未確定にしない）。
  if (!reservation.stripeCheckoutSessionId) {
    throw new SessionIdPendingError();
  }
  if (reservation.stripeCheckoutSessionId !== session.id) {
    return { mismatch: 'session_id_mismatch', expectedAmount };
  }

  // amount_total の null チェック（null バイパス禁止）
  if (session.amount_total == null) {
    return { mismatch: 'amount_total_null', expectedAmount };
  }

  // finalPrice の null チェック（null バイパス禁止）
  // waiting_payment の予約には必ず finalPrice が設定されているはずだが、
  // 万一 null の場合は期待金額不明として照合不能とする。
  if (expectedAmount == null) {
    return { mismatch: 'expected_amount_null', expectedAmount: null };
  }

  if (expectedAmount !== session.amount_total) {
    return { mismatch: 'amount_mismatch', expectedAmount };
  }

  return { mismatch: null, expectedAmount };
}

// ─── Controller ──────────────────────────────────────────────────────────────

@Controller('stripe-webhook')
export class StripeWebhookController {
  private readonly logger = new Logger(StripeWebhookController.name);

  constructor(
    private stripe: StripeService,
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
  ) {}

  // SubscriptionCancelJobService はモジュール外からDIされるが、
  // コントローラーはstaticメソッドを直接呼ぶためフィールドは不要

  private planFromPriceId(priceId: string | null | undefined): Plan | null {
    if (!priceId) return null;
    if (priceId === process.env.STRIPE_PRO_PRICE_ID) return Plan.pro;
    if (priceId === process.env.STRIPE_STANDARD_PRICE_ID) return Plan.standard;
    return null;
  }

  // ─── Billing Webhook ───────────────────────────────────────────────────────

  @Post('billing')
  @HttpCode(200)
  async handleBillingWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') sig: string,
  ) {
    const webhookSecret = process.env.STRIPE_BILLING_WEBHOOK_SECRET;
    if (!webhookSecret)
      throw new BadRequestException('Billing webhook not configured');

    const stripe = new Stripe(process.env.STRIPE_BILLING_SECRET_KEY || '', {
      apiVersion: '2026-04-22.dahlia',
    });
    let event: StripeEvent;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody!, sig, webhookSecret);
    } catch {
      throw new BadRequestException(
        'Billing webhook signature verification failed',
      );
    }

    const accountKey: WebhookAccountKey = 'platform';
    const claim = await tryClaimWebhookEvent(
      this.prisma,
      event.id,
      accountKey,
      event.livemode,
      event.type,
    );

    if (claim.status === 'db_error') {
      this.logger.error('[Billing] DB error claiming webhook event', claim.error);
      throw new ServiceUnavailableException('Webhook processing unavailable');
    }
    if (claim.status === 'done') {
      this.logger.log(`[Billing] Already processed: ${event.id}`);
      return { received: true };
    }
    if (claim.status === 'active') {
      // 別プロセスがリース内で処理中。リース期限後にStripeが再送してくる
      this.logger.log(`[Billing] Event being processed by another instance: ${event.id}`);
      throw new ServiceUnavailableException('Webhook event is being processed');
    }

    const { ownerToken } = claim;
    // LEASE-01: 処理権確認と業務データ更新を同一トランザクション内で保証する
    let postTxFn: (() => Promise<void>) | undefined;
    try {
      postTxFn = await this.prisma.$transaction(async (tx) => {
        // FOR UPDATE で処理権行をロックし、ownerToken を検証する
        const owned = await tx.$queryRaw<{ owner_token: string | null }[]>`
          SELECT owner_token FROM stripe_webhook_events
          WHERE id = ${event.id} AND stripe_account = ${accountKey} AND livemode = ${event.livemode}
          FOR UPDATE
        `;
        if (!owned.length || owned[0].owner_token !== ownerToken) {
          throw new OwnershipLostError();
        }
        // 業務データ更新（tx を使用）
        const afterCommit = await this.processBillingEventInTx(tx, event);
        // 完了記録（同一トランザクション内）
        const updated = Number(await tx.$executeRaw`
          UPDATE stripe_webhook_events
          SET status = 'done', processed_at = NOW(), owner_token = NULL
          WHERE id = ${event.id} AND stripe_account = ${accountKey}
            AND owner_token = ${ownerToken} AND status = 'processing'
        `);
        if (updated === 0) throw new OwnershipLostError();
        return afterCommit;
      }, { timeout: 15000 });
    } catch (err) {
      if (err instanceof OwnershipLostError) {
        this.logger.warn(`[Billing] Ownership lost for event ${event.id} — redelivery needed`);
        throw new ServiceUnavailableException('Webhook ownership lost — redelivery needed');
      }
      const msg = err instanceof Error ? err.message : String(err);
      await markEventFailed(this.prisma, event.id, accountKey, ownerToken, msg);
      throw new ServiceUnavailableException('Billing webhook processing failed');
    }

    // トランザクションコミット後に外部呼び出しを実行する
    if (postTxFn) {
      await postTxFn().catch((err) =>
        this.logger.error('[Billing] Post-transaction callback failed', err),
      );
    }

    return { received: true };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async processBillingEventInTx(tx: any, event: StripeEvent): Promise<(() => Promise<void>) | undefined> {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as {
        mode?: string | null;
        metadata?: Record<string, string> | null;
        customer?: string | null;
        subscription?: string | null;
      };
      if (session.mode === 'subscription') {
        const tenantId = session.metadata?.tenantId;
        const plan = session.metadata?.plan as Plan | undefined;
        const newSubscriptionId = session.subscription;
        if (tenantId && plan && newSubscriptionId) {
          const existing = await tx.tenant.findUnique({
            where: { id: tenantId },
            select: { stripeSubscriptionId: true },
          });
          if (
            existing?.stripeSubscriptionId &&
            existing.stripeSubscriptionId !== newSubscriptionId
          ) {
            this.logger.warn(
              `[Billing] Subscription conflict for tenant ${tenantId}: stored=${existing.stripeSubscriptionId}, new=${newSubscriptionId}`,
            );
          }
          await tx.tenant.update({
            where: { id: tenantId },
            data: {
              plan,
              planStartedAt: new Date(),
              stripeCustomerId: session.customer as string,
              stripeSubscriptionId: newSubscriptionId,
            },
          });
        }
      }
    }

    if (event.type === 'customer.subscription.updated') {
      const sub = event.data.object as {
        id: string;
        customer: string | { id: string };
        items: { data: Array<{ price: { id: string } }> };
        status: string;
      };
      const customerId =
        typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
      const priceId = sub.items?.data?.[0]?.price?.id;
      const plan = this.planFromPriceId(priceId);
      if (
        (sub.status === 'canceled' || sub.status === 'unpaid') &&
        customerId
      ) {
        // プラン解約はプランをfreeに戻すのみ。portalListed/isIndexAllowedは変更しない
        await tx.tenant.updateMany({
          where: { stripeCustomerId: customerId, stripeSubscriptionId: sub.id },
          data: { plan: Plan.free, stripeSubscriptionId: null },
        });
      } else if (plan && customerId) {
        await tx.tenant.updateMany({
          where: { stripeCustomerId: customerId, stripeSubscriptionId: sub.id },
          data: { plan },
        });
      }
    }

    if (event.type === 'invoice.payment_succeeded') {
      const invoice = event.data.object as {
        customer?: string | { id: string } | null;
        subscription?: string | null;
        lines?: { data: Array<{ price?: { id: string } | null }> } | null;
      };
      const customerId =
        typeof invoice.customer === 'string'
          ? invoice.customer
          : invoice.customer?.id;
      const subscriptionId =
        typeof invoice.subscription === 'string' ? invoice.subscription : null;
      if (customerId) {
        const priceId = invoice.lines?.data?.[0]?.price?.id;
        const plan = this.planFromPriceId(priceId);
        const where = subscriptionId
          ? {
              stripeCustomerId: customerId,
              stripeSubscriptionId: subscriptionId,
            }
          : { stripeCustomerId: customerId };
        await tx.tenant.updateMany({
          where,
          data: {
            planStartedAt: new Date(),
            ...(plan ? { plan } : {}),
          },
        });
      }
    }

    if (event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object as {
        id: string;
        customer: string | { id: string };
      };
      const customerId =
        typeof subscription.customer === 'string'
          ? subscription.customer
          : subscription.customer.id;
      if (customerId) {
        // 契約削除はプランをfreeに戻すのみ。portalListed/isIndexAllowedは変更しない
        await tx.tenant.updateMany({
          where: {
            stripeCustomerId: customerId,
            stripeSubscriptionId: subscription.id,
          },
          data: { plan: Plan.free, stripeSubscriptionId: null },
        });
      }
    }

    // Billing イベントに外部呼び出しは不要
    return undefined;
  }

  // ─── Connect Webhook ───────────────────────────────────────────────────────

  @Post('connect')
  @HttpCode(200)
  async handleConnectWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') sig: string,
  ) {
    const webhookSecret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    if (!webhookSecret) {
      this.logger.warn('[Connect] STRIPE_CONNECT_WEBHOOK_SECRET is not set');
      throw new ServiceUnavailableException('Connect webhook not configured');
    }

    const stripe = new Stripe(process.env.STRIPE_CONNECT_SECRET_KEY || '', {
      apiVersion: '2026-04-22.dahlia',
    });
    let event: StripeEvent;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody!, sig, webhookSecret);
    } catch {
      throw new BadRequestException(
        'Connect webhook signature verification failed',
      );
    }

    const accountId = (event as unknown as { account?: string }).account;
    if (!accountId) {
      this.logger.warn('[Connect] Event has no account field — ignoring');
      return { received: true };
    }

    const accountKey: WebhookAccountKey = accountId;
    const claim = await tryClaimWebhookEvent(
      this.prisma,
      event.id,
      accountKey,
      event.livemode,
      event.type,
    );

    if (claim.status === 'db_error') {
      this.logger.error('[Connect] DB error claiming webhook event', claim.error);
      throw new ServiceUnavailableException('Webhook processing unavailable');
    }
    if (claim.status === 'done') {
      this.logger.log(`[Connect] Already processed: ${event.id} account=${accountId}`);
      return { received: true };
    }
    if (claim.status === 'active') {
      this.logger.log(
        `[Connect] Event being processed by another instance: ${event.id} account=${accountId}`,
      );
      throw new ServiceUnavailableException('Webhook event is being processed');
    }

    const { ownerToken } = claim;
    // LEASE-01: 処理権確認と業務データ更新を同一トランザクション内で保証する
    let postTxFn: (() => Promise<void>) | undefined;
    try {
      postTxFn = await this.prisma.$transaction(async (tx) => {
        const owned = await tx.$queryRaw<{ owner_token: string | null }[]>`
          SELECT owner_token FROM stripe_webhook_events
          WHERE id = ${event.id} AND stripe_account = ${accountKey} AND livemode = ${event.livemode}
          FOR UPDATE
        `;
        if (!owned.length || owned[0].owner_token !== ownerToken) {
          throw new OwnershipLostError();
        }
        const afterCommit = await this.processConnectEventInTx(tx, event, accountId);
        const updated = Number(await tx.$executeRaw`
          UPDATE stripe_webhook_events
          SET status = 'done', processed_at = NOW(), owner_token = NULL
          WHERE id = ${event.id} AND stripe_account = ${accountKey}
            AND owner_token = ${ownerToken} AND status = 'processing'
        `);
        if (updated === 0) throw new OwnershipLostError();
        return afterCommit;
      }, { timeout: 15000 });
    } catch (err) {
      if (err instanceof OwnershipLostError) {
        this.logger.warn(`[Connect] Ownership lost for event ${event.id} — redelivery needed`);
        throw new ServiceUnavailableException('Webhook ownership lost — redelivery needed');
      }
      if (err instanceof SessionIdPendingError) {
        this.logger.log(`[Connect] Session not yet stored for event ${event.id} — marking failed for Stripe retry`);
        await markEventFailed(this.prisma, event.id, accountKey, ownerToken, 'session_id_pending');
        throw new ServiceUnavailableException('Checkout session not yet stored — will retry');
      }
      const msg = err instanceof Error ? err.message : String(err);
      await markEventFailed(this.prisma, event.id, accountKey, ownerToken, msg);
      throw new ServiceUnavailableException('Connect webhook processing failed');
    }

    if (postTxFn) {
      await postTxFn().catch((err) =>
        this.logger.error('[Connect] Post-transaction callback failed', err),
      );
    }

    return { received: true };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async processConnectEventInTx(tx: any, event: StripeEvent, accountId: string): Promise<(() => Promise<void>) | undefined> {
    const uuidRe =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as CheckoutSessionPayload & {
        mode?: string | null;
        customer?: string | null;
        subscription?: string | null;
      };

      if (session.mode !== 'subscription') {
        if (session.payment_status !== 'paid') {
          this.logger.log(
            `[Connect] checkout.session.completed payment_status=${session.payment_status} — skipping`,
          );
          return undefined;
        }

        const tenant = await tx.tenant.findFirst({
          where: { stripeAccountId: accountId },
          select: { id: true, name: true },
        });
        if (!tenant) {
          this.logger.warn(
            `[Connect] Unknown accountId=${accountId} — ignoring`,
          );
          return undefined;
        }

        const reservationId = session.metadata?.reservationId;
        // cs_ は stripeCheckoutSessionId へ、pi_ のみ stripePaymentIntentId へ（A-3: ID分離）
        const paymentIntentId =
          typeof session.payment_intent === 'string' &&
          session.payment_intent.startsWith('pi_')
            ? session.payment_intent
            : null;

        if (reservationId && uuidRe.test(reservationId)) {
          const verifyResult = await verifyCheckoutSession(
            tx,
            reservationId,
            tenant.id,
            { ...session, livemode: event.livemode },
            event.livemode,
          );

          if (verifyResult.mismatch) {
            await this.recordPaymentDispute(tx, {
              webhookEventId: event.id,
              stripeAccount: accountId,
              livemode: event.livemode,
              reservationId,
              expectedAmount: verifyResult.expectedAmount,
              actualAmount: session.amount_total ?? null,
              currency: session.currency ?? null,
              stripeSessionId: session.id,
              tenantId: tenant.id,
              mismatchReason: verifyResult.mismatch,
              auditFields: {
                session_id: session.id,
                amount_total: session.amount_total,
                currency: session.currency,
                payment_status: session.payment_status,
                livemode: event.livemode,
                metadata_reservation_id: session.metadata?.reservationId,
                metadata_tenant_id: session.metadata?.tenantId,
              },
            });
            this.logger.warn(
              `[Connect] Payment dispute recorded: res=${reservationId} reason=${verifyResult.mismatch} event=${event.id}`,
            );
            // 照合不一致は 200 で返す（Stripeへの再送不要。管理者が手動で確認する）
            return undefined;
          }

          await tx.reservation.updateMany({
            where: {
              id: reservationId,
              tenantId: tenant.id,
              status: ReservationStatus.waiting_payment,
            },
            data: {
              status: ReservationStatus.reserved,
              paidAt: new Date(),
              paymentStatus: 'paid',
              stripeCheckoutSessionId: session.id,
              stripePaymentIntentId: paymentIntentId,
              // TX内でretryAtを設定しスケジューラが回収可能にする。
              // postTxFnが正常に実行された場合、sendPaymentNotifyIfEnabledが
              // paymentNotifiedAtをセットしてスケジューラからの二重送信を防ぐ。
              paymentNotifyRetryAt: new Date(),
            },
          });

          this.logger.log(
            `[Connect] Payment succeeded: tenant=${tenant.id}(${tenant.name}) session=${session.id} amount=${session.amount_total}`,
          );

          // 外部呼び出しはトランザクションコミット後に実行する
          const capturedReservationId = reservationId;
          const capturedTenantId = tenant.id;
          const capturedAmount = session.amount_total;
          const capturedPaymentIntentId = paymentIntentId;
          return async () => {
            if (capturedPaymentIntentId) {
              this.stripe
                .getPaymentIntentWithFees(capturedPaymentIntentId, accountId)
                .then(({ stripeFeeAmount, balanceTxnId, applicationFeeId }) => {
                  return this.prisma.reservation.updateMany({
                    where: { id: capturedReservationId, tenantId: capturedTenantId },
                    data: {
                      ...(stripeFeeAmount != null ? { stripeFeeAmount } : {}),
                      ...(balanceTxnId
                        ? { stripeBalanceTransactionId: balanceTxnId }
                        : {}),
                      ...(applicationFeeId
                        ? { stripeApplicationFeeId: applicationFeeId }
                        : {}),
                    },
                  });
                })
                .catch((err) =>
                  this.logger.error(
                    `[Connect] Fee fetch failed res=${capturedReservationId}`,
                    err,
                  ),
                );
            }
            await this.sendPaymentNotifyIfEnabled(
              capturedReservationId,
              capturedTenantId,
              capturedAmount,
            ).catch((err) =>
              this.logger.error(
                `[Connect] Payment notify failed res=${capturedReservationId}`,
                err,
              ),
            );
          };
        }
      }

      // ─── サブスク会員 Checkout 完了 ─────────────────────────────────────────
      if (
        session.mode === 'subscription' &&
        session.metadata?.type === 'member_subscription'
      ) {
        if (session.payment_status !== 'paid') {
          this.logger.warn(
            `[Connect] Subscription checkout payment_status=${session.payment_status} — not activating`,
          );
          return undefined;
        }

        const memberId = session.metadata?.memberId;
        const planId = session.metadata?.planId;
        const tenantId = session.metadata?.tenantId;
        const subscriptionId = session.subscription;
        const customerId = session.customer;

        if (memberId && planId && tenantId && subscriptionId) {
          const tenant = await tx.tenant.findFirst({
            where: { id: tenantId, stripeAccountId: accountId },
            select: {
              id: true,
              lineChannelAccessToken: true,
              subscriptionNotifyEnabled: true,
              subscriptionNotifyTemplate: true,
            },
          });
          if (tenant) {
            const existingSub = await tx.memberSubscription.findUnique({
              where: { memberId_planId: { memberId, planId } },
              select: { stripeSubscriptionId: true, status: true, joinNotifiedAt: true },
            });

            // SUB-CANCEL-13.4: 新サブスクとして有効化しようとしているsubscriptionIdが
            // 解約意図ジョブの対象になっていないことを確認する。
            // 通常は起きないが、Stripe側でのサブスク再利用やテスト環境での再現シナリオに対応。
            const activeCancelForNewSub = await tx.$queryRaw<{ id: string }[]>`
              SELECT id FROM stripe_subscription_cancel_jobs
              WHERE old_sub_id = ${subscriptionId}
                AND status IN ('pending', 'processing', 'cancelling')
              LIMIT 1
            `;
            if (activeCancelForNewSub.length > 0) {
              this.logger.warn(
                `[Connect] Cannot activate sub=${subscriptionId}: active cancel job=${activeCancelForNewSub[0].id} exists`,
              );
              return undefined;
            }


            // E-03: 承認済み仕様に基づく二重契約防止
            // active/past_due: 新サブをキャンセル+dispute記録（既存を維持）
            // incomplete: 新サブをキャンセル、既存の復旧を優先
            if (
              existingSub?.stripeSubscriptionId &&
              existingSub.stripeSubscriptionId !== subscriptionId
            ) {
              const existingStatus = existingSub.status as string;
              if (['active', 'past_due'].includes(existingStatus)) {
                this.logger.warn(
                  `[Connect] E-03 duplicate: existing=${existingSub.stripeSubscriptionId}(${existingStatus}) new=${subscriptionId} — cancelling new`,
                );
                await SubscriptionCancelJobService.createJobInTx(tx, {
                  stripeAccount: accountId,
                  livemode: event.livemode,
                  tenantId,
                  memberId,
                  oldSubId: subscriptionId,
                  newSubId: existingSub.stripeSubscriptionId,
                });
                await this.recordPaymentDispute(tx, {
                  webhookEventId: event.id,
                  stripeAccount: accountId,
                  livemode: event.livemode,
                  tenantId,
                  stripeSessionId: (session as any).id ?? null,
                  mismatchReason: `duplicate_subscription:existing=${existingSub.stripeSubscriptionId}(${existingStatus})`,
                  auditFields: { subscriptionId, sessionId: (session as any).id },
                });
                return undefined;
              }
              if (existingStatus === 'incomplete') {
                this.logger.warn(
                  `[Connect] E-03 duplicate: existing=${existingSub.stripeSubscriptionId}(incomplete) new=${subscriptionId} — cancelling new`,
                );
                await SubscriptionCancelJobService.createJobInTx(tx, {
                  stripeAccount: accountId,
                  livemode: event.livemode,
                  tenantId,
                  memberId,
                  oldSubId: subscriptionId,
                  newSubId: existingSub.stripeSubscriptionId,
                });
                return undefined;
              }
            }

            // 冪等ケース（同一subscriptionId）および新規作成
            await tx.memberSubscription.upsert({
              where: { memberId_planId: { memberId, planId } },
              create: {
                tenantId,
                memberId,
                planId,
                status: 'active',
                stripeSubscriptionId: subscriptionId,
                stripeCustomerId: customerId ?? null,
              },
              update: {
                status: 'active',
                stripeSubscriptionId: subscriptionId,
                stripeCustomerId: customerId ?? null,
                cancelledAt: null,
                pendingCancelJobId: null,
              },
            });
            this.logger.log(
              `[Connect] Member subscription activated: tenant=${tenantId} member=${memberId} plan=${planId}`,
            );

            const isFirstActivation =
              !existingSub || existingSub.joinNotifiedAt === null;

            // 外部呼び出し（加入通知のみ）はコミット後に実行する
            return async () => {
              // （解約はジョブサービスが非同期処理するため、ここでは実施しない）

              if (
                isFirstActivation &&
                tenant.subscriptionNotifyEnabled &&
                tenant.lineChannelAccessToken
              ) {
                try {
                  const member = await this.prisma.member.findUnique({
                    where: { id: memberId },
                    select: { lineUserId: true },
                  });
                  if (member?.lineUserId) {
                    const text =
                      tenant.subscriptionNotifyTemplate?.trim() ||
                      'サブスクリプションへのご加入ありがとうございます！';
                    await this.lineMessaging.sendPushMessage(
                      tenant.lineChannelAccessToken,
                      member.lineUserId,
                      text,
                    );
                    await this.prisma.memberSubscription.update({
                      where: { memberId_planId: { memberId, planId } },
                      data: { joinNotifiedAt: new Date() },
                    });
                    this.logger.log(
                      `[SubNotify] 加入完了通知送信 member=${memberId}`,
                    );
                  }
                } catch (notifyErr) {
                  this.logger.error(
                    `[SubNotify] 通知失敗 member=${memberId}: ${notifyErr}`,
                  );
                  try {
                    await this.prisma.memberSubscription.update({
                      where: { memberId_planId: { memberId, planId } },
                      data: {
                        joinNotifyRetryCount: { increment: 1 },
                        joinNotifyFailedAt: new Date(),
                      },
                    });
                  } catch {}
                }
              }
            };
          }
        }
      }
    }

    if (event.type === 'checkout.session.async_payment_succeeded') {
      const session = event.data.object as CheckoutSessionPayload;
      if (session.payment_status !== 'paid') {
        this.logger.log(
          `[Connect] async_payment_succeeded with payment_status=${session.payment_status} — skipping`,
        );
        return undefined;
      }
      const tenant = await tx.tenant.findFirst({
        where: { stripeAccountId: accountId },
        select: { id: true, name: true },
      });
      if (!tenant) {
        this.logger.warn(`[Connect] Unknown accountId=${accountId} — ignoring`);
        return undefined;
      }

      const reservationId = session.metadata?.reservationId;
      const asyncPaymentIntentId =
        typeof session.payment_intent === 'string' &&
        session.payment_intent.startsWith('pi_')
          ? session.payment_intent
          : null;

      if (reservationId && uuidRe.test(reservationId)) {
        const verifyResult = await verifyCheckoutSession(
          tx,
          reservationId,
          tenant.id,
          { ...session, livemode: event.livemode },
          event.livemode,
        );

        if (verifyResult.mismatch) {
          await this.recordPaymentDispute(tx, {
            webhookEventId: event.id,
            stripeAccount: accountId,
            livemode: event.livemode,
            reservationId,
            expectedAmount: verifyResult.expectedAmount,
            actualAmount: session.amount_total ?? null,
            currency: session.currency ?? null,
            stripeSessionId: session.id,
            tenantId: tenant.id,
            mismatchReason: verifyResult.mismatch,
            auditFields: {
              session_id: session.id,
              amount_total: session.amount_total,
              currency: session.currency,
              payment_status: session.payment_status,
              livemode: event.livemode,
              metadata_reservation_id: session.metadata?.reservationId,
              metadata_tenant_id: session.metadata?.tenantId,
            },
          });
          this.logger.warn(
            `[Connect] Async payment dispute: res=${reservationId} reason=${verifyResult.mismatch}`,
          );
          return undefined;
        }

        this.logger.log(
          `[Connect] Async payment succeeded: tenant=${tenant.id}(${tenant.name}) session=${session.id} amount=${session.amount_total}`,
        );
        await tx.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId: tenant.id,
            status: ReservationStatus.waiting_payment,
          },
          data: {
            status: ReservationStatus.reserved,
            paidAt: new Date(),
            paymentStatus: 'paid',
            stripeCheckoutSessionId: session.id,
            stripePaymentIntentId: asyncPaymentIntentId,
            paymentNotifyRetryAt: new Date(),
          },
        });

        const capturedReservationId = reservationId;
        const capturedTenantId = tenant.id;
        const capturedAsyncPaymentIntentId = asyncPaymentIntentId;
        return async () => {
          if (capturedAsyncPaymentIntentId) {
            this.stripe
              .getPaymentIntentWithFees(capturedAsyncPaymentIntentId, accountId)
              .then(({ stripeFeeAmount, balanceTxnId, applicationFeeId }) => {
                return this.prisma.reservation.updateMany({
                  where: { id: capturedReservationId, tenantId: capturedTenantId },
                  data: {
                    ...(stripeFeeAmount != null ? { stripeFeeAmount } : {}),
                    ...(balanceTxnId
                      ? { stripeBalanceTransactionId: balanceTxnId }
                      : {}),
                    ...(applicationFeeId
                      ? { stripeApplicationFeeId: applicationFeeId }
                      : {}),
                  },
                });
              })
              .catch((err) =>
                this.logger.error(
                  `[Connect] Async fee fetch failed res=${capturedReservationId}`,
                  err,
                ),
              );
          }
        };
      }
    }

    if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as {
        id: string;
        metadata?: Record<string, string> | null;
      };
      const tenant = await tx.tenant.findFirst({
        where: { stripeAccountId: accountId },
        select: { id: true },
      });
      this.logger.warn(
        `[Connect] Async payment failed: tenant=${tenant?.id ?? 'unknown'} session=${session.id}`,
      );
      const reservationId = session.metadata?.reservationId;
      if (reservationId && uuidRe.test(reservationId) && tenant) {
        await tx.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId: tenant.id,
            status: ReservationStatus.waiting_payment,
          },
          data: { status: ReservationStatus.cancelled, paymentStatus: 'failed' },
        });
      }
    }

    if (event.type === 'checkout.session.expired') {
      const session = event.data.object as {
        id: string;
        metadata?: Record<string, string> | null;
      };
      const reservationId = session.metadata?.reservationId;
      if (reservationId && uuidRe.test(reservationId)) {
        const tenant = await tx.tenant.findFirst({
          where: { stripeAccountId: accountId },
          select: { id: true },
        });
        if (tenant) {
          this.logger.log(
            `[Connect] Session expired: tenant=${tenant.id} session=${session.id} — releasing slot`,
          );
          await tx.reservation.updateMany({
            where: {
              id: reservationId,
              tenantId: tenant.id,
              status: ReservationStatus.waiting_payment,
            },
            data: {
              status: ReservationStatus.cancelled,
              paymentStatus: 'expired',
            },
          });
        }
      }
    }

    if (event.type === 'customer.subscription.updated') {
      const sub = event.data.object as unknown as {
        id: string;
        status: string;
        current_period_end: number;
        metadata?: Record<string, string> | null;
      };
      const memberId = sub.metadata?.memberId;
      const planId = sub.metadata?.planId;
      if (memberId && planId) {
        const statusMap: Record<string, string> = {
          active: 'active',
          past_due: 'past_due',
          canceled: 'cancelled',
          unpaid: 'past_due',
          incomplete: 'incomplete',
          incomplete_expired: 'cancelled',
          trialing: 'active',
        };
        const newStatus = statusMap[sub.status] ?? sub.status;
        // SUB-CANCEL-18 TOCTOU対策: 解約ジョブが処理中の場合、active/past_due/incomplete への復元を阻止
        const isProtectedStatus = ['active', 'past_due', 'incomplete'].includes(newStatus);
        // SUB-CANCEL-13.4: stripe_subscription_cancel_jobs を共通の状態管理として使用。
        // pending_cancel_job_id（member_subscriptionsカラム）はrowのstripeSubscriptionIdが
        // 変わっても古いジョブのIDが残る可能性があり信頼性が低い。
        // ジョブテーブルのステータスはsubscription IDにより直接キーされており正確。
        if (isProtectedStatus) {
          const activeCancelJobs = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM stripe_subscription_cancel_jobs
            WHERE old_sub_id = ${sub.id}
              AND status IN ('pending', 'processing', 'cancelling')
            LIMIT 1
          `;
          if (activeCancelJobs.length > 0) {
            this.logger.warn(
              `[Connect] Blocked reactivation of sub=${sub.id}: active cancel job=${activeCancelJobs[0].id}`,
            );
            return undefined;
          }
        }
        await tx.memberSubscription.updateMany({
          where: { stripeSubscriptionId: sub.id },
          data: {
            status: newStatus,
            currentPeriodEnd: new Date(sub.current_period_end * 1000),
            ...(newStatus === 'cancelled' ? { cancelledAt: new Date() } : {}),
          },
        });
        this.logger.log(
          `[Connect] Member subscription updated: sub=${sub.id} status=${newStatus}`,
        );
      }
    }

    if (event.type === 'customer.subscription.deleted') {
      const sub = event.data.object as {
        id: string;
        metadata?: Record<string, string> | null;
      };
      await tx.memberSubscription.updateMany({
        where: { stripeSubscriptionId: sub.id },
        data: { status: 'cancelled', cancelledAt: new Date() },
      });
      this.logger.log(`[Connect] Member subscription deleted: sub=${sub.id}`);
    }

    if (event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as {
        subscription?: string | null;
      };
      if (invoice.subscription) {
        await tx.memberSubscription.updateMany({
          where: {
            stripeSubscriptionId: invoice.subscription,
            status: 'active',
          },
          data: { status: 'past_due' },
        });
        this.logger.warn(
          `[Connect] Invoice payment failed: sub=${invoice.subscription}`,
        );
      }
    }

    if (event.type === 'invoice.paid') {
      const invoice = event.data.object as {
        subscription?: string | null;
        billing_reason?: string | null;
      };
      if (invoice.subscription) {
        // SUB-CANCEL-13.4: stripe_subscription_cancel_jobs を共通の状態管理として使用
        const activeCancelJobs = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM stripe_subscription_cancel_jobs
          WHERE old_sub_id = ${invoice.subscription}
            AND status IN ('pending', 'processing', 'cancelling')
          LIMIT 1
        `;
        if (activeCancelJobs.length > 0) {
          this.logger.warn(
            `[Connect] Blocked invoice.paid reactivation of sub=${invoice.subscription}: active cancel job=${activeCancelJobs[0].id}`,
          );
        } else {
          await tx.memberSubscription.updateMany({
            where: {
              stripeSubscriptionId: invoice.subscription,
              status: { in: ['past_due', 'incomplete'] },
            },
            data: { status: 'active' },
          });
          this.logger.log(
            `[Connect] Invoice paid, subscription restored: sub=${invoice.subscription}`,
          );
        }
      }
    }

    return undefined;
  }

  // ─── Direct (旧テナント別) Webhook ─────────────────────────────────────────

  @Post(':tenantId')
  @HttpCode(200)
  async handleWebhook(
    @Param('tenantId') tenantId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') sig: string,
  ) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant?.stripeWebhookSecret)
      throw new BadRequestException('Webhook not configured');

    let event: StripeEvent;
    try {
      event = this.stripe.constructEvent(
        tenant.stripeWebhookSecret,
        req.rawBody!,
        sig,
      );
    } catch {
      throw new BadRequestException('Webhook signature verification failed');
    }

    const accountKey: WebhookAccountKey = `tenant:${tenantId}`;
    const claim = await tryClaimWebhookEvent(
      this.prisma,
      event.id,
      accountKey,
      event.livemode,
      event.type,
    );

    if (claim.status === 'db_error') {
      this.logger.error('[Direct] DB error claiming webhook event', claim.error);
      throw new ServiceUnavailableException('Webhook processing unavailable');
    }
    if (claim.status === 'done') {
      this.logger.log(`[Direct] Already processed: ${event.id} tenant=${tenantId}`);
      return { received: true };
    }
    if (claim.status === 'active') {
      this.logger.log(
        `[Direct] Event being processed by another instance: ${event.id} tenant=${tenantId}`,
      );
      throw new ServiceUnavailableException('Webhook event is being processed');
    }

    const { ownerToken } = claim;
    // LEASE-01: 処理権確認と業務データ更新を同一トランザクション内で保証する
    let postTxFn: (() => Promise<void>) | undefined;
    try {
      postTxFn = await this.prisma.$transaction(async (tx) => {
        const owned = await tx.$queryRaw<{ owner_token: string | null }[]>`
          SELECT owner_token FROM stripe_webhook_events
          WHERE id = ${event.id} AND stripe_account = ${accountKey} AND livemode = ${event.livemode}
          FOR UPDATE
        `;
        if (!owned.length || owned[0].owner_token !== ownerToken) {
          throw new OwnershipLostError();
        }
        const afterCommit = await this.processDirectEventInTx(tx, event, tenantId);
        const updated = Number(await tx.$executeRaw`
          UPDATE stripe_webhook_events
          SET status = 'done', processed_at = NOW(), owner_token = NULL
          WHERE id = ${event.id} AND stripe_account = ${accountKey}
            AND owner_token = ${ownerToken} AND status = 'processing'
        `);
        if (updated === 0) throw new OwnershipLostError();
        return afterCommit;
      }, { timeout: 15000 });
    } catch (err) {
      if (err instanceof OwnershipLostError) {
        this.logger.warn(`[Direct] Ownership lost for event ${event.id} tenant=${tenantId}`);
        throw new ServiceUnavailableException('Webhook ownership lost — redelivery needed');
      }
      if (err instanceof SessionIdPendingError) {
        this.logger.log(`[Direct] Session not yet stored for event ${event.id} tenant=${tenantId} — marking failed for Stripe retry`);
        await markEventFailed(this.prisma, event.id, accountKey, ownerToken, 'session_id_pending');
        throw new ServiceUnavailableException('Checkout session not yet stored — will retry');
      }
      const msg = err instanceof Error ? err.message : String(err);
      await markEventFailed(this.prisma, event.id, accountKey, ownerToken, msg);
      throw new ServiceUnavailableException('Direct webhook processing failed');
    }

    if (postTxFn) {
      await postTxFn().catch((err) =>
        this.logger.error('[Direct] Post-transaction callback failed', err),
      );
    }

    return { received: true };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async processDirectEventInTx(tx: any, event: StripeEvent, tenantId: string): Promise<(() => Promise<void>) | undefined> {
    const uuidRe =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as CheckoutSessionPayload & {
        payment_intent?: string | null;
      };
      const reservationId = session.metadata?.reservationId;

      if (reservationId && uuidRe.test(reservationId)) {
        const verifyResult = await verifyCheckoutSession(
          tx,
          reservationId,
          tenantId,
          { ...session, livemode: event.livemode },
          event.livemode,
        );

        if (verifyResult.mismatch) {
          await this.recordPaymentDispute(tx, {
            webhookEventId: event.id,
            stripeAccount: `tenant:${tenantId}`,
            livemode: event.livemode,
            reservationId,
            expectedAmount: verifyResult.expectedAmount,
            actualAmount: session.amount_total ?? null,
            currency: session.currency ?? null,
            stripeSessionId: session.id,
            tenantId,
            mismatchReason: verifyResult.mismatch,
            auditFields: {
              session_id: session.id,
              amount_total: session.amount_total,
              currency: session.currency,
              payment_status: session.payment_status,
              livemode: event.livemode,
            },
          });
          this.logger.warn(
            `[Direct] Payment dispute recorded: res=${reservationId} reason=${verifyResult.mismatch} event=${event.id}`,
          );
          return undefined;
        }

        // cs_ を stripePaymentIntentId に入れない（A-3: ID分離）
        const paymentIntentId =
          typeof session.payment_intent === 'string' &&
          session.payment_intent.startsWith('pi_')
            ? session.payment_intent
            : null;

        await tx.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId,
            status: ReservationStatus.waiting_payment,
          },
          data: {
            status: ReservationStatus.reserved,
            paidAt: new Date(),
            paymentStatus: 'paid',
            stripeCheckoutSessionId: session.id,
            stripePaymentIntentId: paymentIntentId,
            paymentNotifyRetryAt: new Date(),
          },
        });

        const capturedReservationId = reservationId;
        const capturedTenantId = tenantId;
        const capturedAmount = session.amount_total;
        return async () => {
          await this.sendPaymentNotifyIfEnabled(
            capturedReservationId,
            capturedTenantId,
            capturedAmount,
          ).catch((err) =>
            this.logger.error(
              `[Direct] Payment notify failed res=${capturedReservationId}`,
              err,
            ),
          );
        };
      }
    }

    if (event.type === 'checkout.session.expired') {
      const session = event.data.object as {
        metadata?: Record<string, string> | null;
      };
      const reservationId = session.metadata?.reservationId;
      if (reservationId && uuidRe.test(reservationId)) {
        await tx.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId,
            status: ReservationStatus.waiting_payment,
          },
          data: {
            status: ReservationStatus.cancelled,
            paymentStatus: 'expired',
          },
        });
      }
    }

    return undefined;
  }

  // ─── Shared helpers ────────────────────────────────────────────────────────

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async recordPaymentDispute(prisma: any, opts: {
    webhookEventId: string;
    stripeAccount: string;
    livemode: boolean;
    reservationId?: string;
    expectedAmount?: number | null;
    actualAmount?: number | null;
    currency?: string | null;
    stripeSessionId?: string;
    tenantId?: string;
    mismatchReason: string;
    auditFields?: Record<string, unknown>;
  }): Promise<void> {
    // 個人情報を除いた最小限の監査フィールドのみ保存
    const safeAudit = opts.auditFields ? JSON.stringify(opts.auditFields) : null;
    // try/catch は意図的に設けない。
    // DB障害時は上位のWebhookトランザクションが失敗し、Stripeへ500を返して再送させる。
    // ON CONFLICT DO NOTHING: 同一イベントの再処理で監査記録が重複増殖しない。
    // livemode を含む制約でtest/live分離を保証する。
    await prisma.$executeRaw`
      INSERT INTO stripe_payment_disputes
        (webhook_event_id, stripe_account, livemode, reservation_id, expected_amount, actual_amount,
         currency, stripe_session_id, tenant_id, mismatch_reason, raw_session, created_at)
      VALUES
        (${opts.webhookEventId}, ${opts.stripeAccount}, ${opts.livemode},
         ${opts.reservationId ? opts.reservationId : null}::uuid,
         ${opts.expectedAmount ?? null}, ${opts.actualAmount ?? null},
         ${opts.currency ?? null}, ${opts.stripeSessionId ?? null},
         ${opts.tenantId ?? null}, ${opts.mismatchReason},
         ${safeAudit}::jsonb,
         NOW())
      ON CONFLICT (webhook_event_id, stripe_account, livemode) DO NOTHING
    `;
  }

  private async sendPaymentNotifyIfEnabled(
    reservationId: string,
    tenantId: string,
    amountTotal: number | null | undefined,
  ): Promise<void> {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, tenantId },
      select: {
        id: true,
        paymentNotifiedAt: true,
        paymentNotifyRetryKey: true,
        memberId: true,
        eventId: true,
      },
    });
    if (!reservation || reservation.paymentNotifiedAt) return;

    const [event, member, tenant] = await Promise.all([
      this.prisma.event.findUnique({
        where: { id: reservation.eventId },
        select: {
          title: true,
          paymentNotifyEnabled: true,
          paymentNotifyTemplate: true,
        },
      }),
      this.prisma.member.findUnique({
        where: { id: reservation.memberId },
        select: { lineUserId: true },
      }),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { lineChannelAccessToken: true },
      }),
    ]);

    if (!event?.paymentNotifyEnabled) return;
    if (!tenant?.lineChannelAccessToken || !member?.lineUserId) return;

    // Reuse existing retry key or generate new one for idempotent LINE delivery
    const retryKey = reservation.paymentNotifyRetryKey ?? randomUUID();

    // Atomically claim notification right and persist retry key
    const claimed = await this.prisma.reservation.updateMany({
      where: { id: reservationId, tenantId, paymentNotifiedAt: null },
      data: {
        paymentNotifiedAt: new Date(),
        paymentNotifyRetryAt: null,
        paymentNotifyRetryKey: retryKey,
      },
    });
    if (claimed.count === 0) {
      return;
    }

    try {
      await this.lineMessaging.sendPaymentComplete(
        tenant.lineChannelAccessToken,
        member.lineUserId,
        event.title,
        amountTotal ?? 0,
        event.paymentNotifyTemplate,
        retryKey,
      );
    } catch (err) {
      this.logger.error(
        `[PaymentNotify] LINE送信失敗 res=${reservationId}`,
        err,
      );
      // Release claim for retry, preserve retryKey for idempotent resend
      const retryAt = new Date(Date.now() + 5 * 60 * 1000);
      await this.prisma.reservation.update({
        where: { id: reservationId },
        data: {
          paymentNotifiedAt: null,
          paymentNotifyRetryCount: { increment: 1 },
          paymentNotifyRetryAt: retryAt,
          // paymentNotifyRetryKey intentionally preserved for retry
        },
      });
      throw err;
    }
  }
}
