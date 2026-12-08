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
import Stripe from 'stripe';
import { Plan, ReservationStatus } from '@prisma/client';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';

type StripeEvent = ReturnType<StripeService['constructEvent']>;

@Controller('stripe-webhook')
export class StripeWebhookController {
  private readonly logger = new Logger(StripeWebhookController.name);

  constructor(
    private stripe: StripeService,
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
  ) {}

  private planFromPriceId(priceId: string | null | undefined): Plan | null {
    if (!priceId) return null;
    if (priceId === process.env.STRIPE_PRO_PRICE_ID) return Plan.pro;
    if (priceId === process.env.STRIPE_STANDARD_PRICE_ID) return Plan.standard;
    return null;
  }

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
          // 旧サブスクリプションが残っている場合はキャンセル（二重課金防止）
          const existing = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { stripeSubscriptionId: true },
          });
          if (
            existing?.stripeSubscriptionId &&
            existing.stripeSubscriptionId !== newSubscriptionId
          ) {
            // 不整合を検知してもWebhookから自動キャンセルしない。管理者が判断する
            this.logger.warn(
              `[Billing] Subscription conflict for tenant ${tenantId}: stored=${existing.stripeSubscriptionId}, new=${newSubscriptionId}`,
            );
          }
          await this.prisma.tenant.update({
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

    // サブスクリプションのプランが変更された場合（Price IDからプランを特定）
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
      // canceled/unpaid はサブスクリプション削除イベントと同等に扱う
      if (
        (sub.status === 'canceled' || sub.status === 'unpaid') &&
        customerId
      ) {
        await this.prisma.tenant.updateMany({
          where: { stripeCustomerId: customerId, stripeSubscriptionId: sub.id },
          data: { plan: Plan.free, stripeSubscriptionId: null },
        });
      } else if (plan && customerId) {
        // stripeSubscriptionId で絞ることで古いイベントの誤適用を防ぐ
        await this.prisma.tenant.updateMany({
          where: { stripeCustomerId: customerId, stripeSubscriptionId: sub.id },
          data: { plan },
        });
      }
    }

    // 支払い成功：Price IDからプランを特定して復元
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
        // subscription IDで絞ることで、旧サブスクリプションの遅延イベントを無視する
        const where = subscriptionId
          ? { stripeCustomerId: customerId, stripeSubscriptionId: subscriptionId }
          : { stripeCustomerId: customerId };
        await this.prisma.tenant.updateMany({
          where,
          data: {
            planStartedAt: new Date(),
            ...(plan ? { plan } : {}),
          },
        });
      }
    }

    // サブスクリプション削除：ID照合で確実に対象を特定してからダウングレード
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
        // stripeSubscriptionId が一致する場合のみダウングレード
        // （古いサブスクリプションの削除イベントで現在の有効プランを誤解除しない）
        await this.prisma.tenant.updateMany({
          where: {
            stripeCustomerId: customerId,
            stripeSubscriptionId: subscription.id,
          },
          data: { plan: Plan.free, stripeSubscriptionId: null },
        });
      }
    }

    // invoice.payment_failed: Stripeが自動リトライするため即時ダウングレードしない
    // 最終的に customer.subscription.deleted / subscription.updated(canceled) が来るまで
    // 有料プランのアクセスを維持する

    return { received: true };
  }

  @Post('connect')
  @HttpCode(200)
  async handleConnectWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') sig: string,
  ) {
    const webhookSecret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    if (!webhookSecret) {
      // 環境変数未設定: 本体起動は妨げないが、このエンドポイントは受付不可として503を返す
      this.logger.warn('[Connect] STRIPE_CONNECT_WEBHOOK_SECRET is not set');
      throw new ServiceUnavailableException('Connect webhook not configured');
    }

    const stripe = new Stripe(process.env.STRIPE_BILLING_SECRET_KEY || '', {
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

    // Direct Charges 方式: プラットフォームWebhookに account フィールドで Connected Account を識別
    const accountId = (event as unknown as { account?: string }).account;
    if (!accountId) {
      this.logger.warn('[Connect] Event has no account field — ignoring');
      return { received: true };
    }

    // metadata.reservationId が有効なUUIDであればイベント事前決済、なければCOMIUペイ決済リンク
    const uuidRe =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as {
        id: string;
        mode?: string | null;
        payment_status?: string | null;
        amount_total?: number | null;
        metadata?: Record<string, string> | null;
        payment_intent?: string | null;
      };

      // サブスクリプションモードはサブスク専用ハンドラ（後述）で処理する
      if (session.mode !== 'subscription') {
        // payment_status が paid の場合のみ成功として扱う（非同期決済の中間状態を除外）
        if (session.payment_status !== 'paid') {
          this.logger.log(
            `[Connect] checkout.session.completed payment_status=${session.payment_status} — skipping`,
          );
          return { received: true };
        }

        // stripeAccountId でテナントの所有関係を検証
        const tenant = await this.prisma.tenant.findFirst({
          where: { stripeAccountId: accountId },
          select: { id: true, name: true },
        });
        if (!tenant) {
          this.logger.warn(`[Connect] Unknown accountId=${accountId} — ignoring`);
          return { received: true };
        }

        this.logger.log(
          `[Connect] Payment succeeded: tenant=${tenant.id}(${tenant.name}) session=${session.id} amount=${session.amount_total}`,
        );

        // イベント事前決済: reservationId が UUID → 予約を確定する
        const reservationId = session.metadata?.reservationId;
        const paymentIntentId = (session.payment_intent as string | null) ?? null;
        if (reservationId && uuidRe.test(reservationId)) {
          await this.prisma.reservation.updateMany({
            where: {
              id: reservationId,
              tenantId: tenant.id,
              status: ReservationStatus.waiting_payment,
            },
            data: {
              status: ReservationStatus.reserved,
              paidAt: new Date(),
              paymentStatus: 'paid',
              stripePaymentIntentId: paymentIntentId,
            },
          });

          // Stripe手数料・Application Fee IDを非同期で取得してDB保存
          if (paymentIntentId) {
            this.stripe.getPaymentIntentWithFees(paymentIntentId, accountId)
              .then(({ stripeFeeAmount, balanceTxnId, applicationFeeId }) => {
                return this.prisma.reservation.updateMany({
                  where: { id: reservationId, tenantId: tenant.id },
                  data: {
                    ...(stripeFeeAmount != null ? { stripeFeeAmount } : {}),
                    ...(balanceTxnId ? { stripeBalanceTransactionId: balanceTxnId } : {}),
                    ...(applicationFeeId ? { stripeApplicationFeeId: applicationFeeId } : {}),
                  },
                });
              })
              .catch((err) =>
                this.logger.error(`[Connect] Fee fetch failed res=${reservationId}`, err),
              );
          }

          // 決済完了通知（paymentNotifyEnabled かつ未送信の場合のみ）
          await this.sendPaymentNotifyIfEnabled(reservationId, tenant.id, session.amount_total).catch(
            err => this.logger.error(`[Connect] Payment notify failed res=${reservationId}`, err),
          );
        }
        // reservationId がない場合は COMIUペイ決済リンク: 予約レコードなし、ログのみ
      }
    }

    if (event.type === 'checkout.session.async_payment_succeeded') {
      const session = event.data.object as {
        id: string;
        payment_status?: string | null;
        amount_total?: number | null;
        metadata?: Record<string, string> | null;
        payment_intent?: string | null;
      };
      // 非同期決済でも payment_status が paid の場合のみ成功として扱う
      if (session.payment_status !== 'paid') {
        this.logger.log(
          `[Connect] async_payment_succeeded with payment_status=${session.payment_status} — skipping`,
        );
        return { received: true };
      }
      const tenant = await this.prisma.tenant.findFirst({
        where: { stripeAccountId: accountId },
        select: { id: true, name: true },
      });
      if (!tenant) {
        this.logger.warn(`[Connect] Unknown accountId=${accountId} — ignoring`);
        return { received: true };
      }
      this.logger.log(
        `[Connect] Async payment succeeded: tenant=${tenant.id}(${tenant.name}) session=${session.id} amount=${session.amount_total}`,
      );
      const reservationId = session.metadata?.reservationId;
      const asyncPaymentIntentId = (session.payment_intent as string | null) ?? null;
      if (reservationId && uuidRe.test(reservationId)) {
        await this.prisma.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId: tenant.id,
            status: ReservationStatus.waiting_payment,
          },
          data: {
            status: ReservationStatus.reserved,
            paidAt: new Date(),
            paymentStatus: 'paid',
            stripePaymentIntentId: asyncPaymentIntentId,
          },
        });
        if (asyncPaymentIntentId) {
          this.stripe.getPaymentIntentWithFees(asyncPaymentIntentId, accountId)
            .then(({ stripeFeeAmount, balanceTxnId, applicationFeeId }) => {
              return this.prisma.reservation.updateMany({
                where: { id: reservationId, tenantId: tenant.id },
                data: {
                  ...(stripeFeeAmount != null ? { stripeFeeAmount } : {}),
                  ...(balanceTxnId ? { stripeBalanceTransactionId: balanceTxnId } : {}),
                  ...(applicationFeeId ? { stripeApplicationFeeId: applicationFeeId } : {}),
                },
              });
            })
            .catch((err) =>
              this.logger.error(`[Connect] Async fee fetch failed res=${reservationId}`, err),
            );
        }
      }
    }

    if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as {
        id: string;
        metadata?: Record<string, string> | null;
      };
      const tenant = await this.prisma.tenant.findFirst({
        where: { stripeAccountId: accountId },
        select: { id: true },
      });
      this.logger.warn(
        `[Connect] Async payment failed: tenant=${tenant?.id ?? 'unknown'} session=${session.id}`,
      );
      const reservationId = session.metadata?.reservationId;
      if (reservationId && uuidRe.test(reservationId) && tenant) {
        await this.prisma.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId: tenant.id,
            status: ReservationStatus.waiting_payment,
          },
          data: { status: ReservationStatus.cancelled, paymentStatus: 'failed' },
        });
      }
    }

    // 決済画面を開いたまま離脱し、Stripeのチェックアウトセッション自体が期限切れになった場合は
    // 確保していた枠を解放する（COMIUペイ決済リンクには reservationId がないのでスキップ）
    if (event.type === 'checkout.session.expired') {
      const session = event.data.object as {
        id: string;
        metadata?: Record<string, string> | null;
      };
      const reservationId = session.metadata?.reservationId;
      if (reservationId && uuidRe.test(reservationId)) {
        const tenant = await this.prisma.tenant.findFirst({
          where: { stripeAccountId: accountId },
          select: { id: true },
        });
        if (tenant) {
          this.logger.log(
            `[Connect] Session expired: tenant=${tenant.id} session=${session.id} — releasing slot`,
          );
          await this.prisma.reservation.updateMany({
            where: {
              id: reservationId,
              tenantId: tenant.id,
              status: ReservationStatus.waiting_payment,
            },
            data: { status: ReservationStatus.cancelled, paymentStatus: 'expired' },
          });
        }
      }
    }

    // ─── サブスク会員 Checkout 完了 ─────────────────────────────────────────
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as {
        id: string;
        mode?: string | null;
        payment_status?: string | null;
        metadata?: Record<string, string> | null;
        customer?: string | null;
        subscription?: string | null;
      };
      if (
        session.mode === 'subscription' &&
        session.metadata?.type === 'member_subscription'
      ) {
        // ① 初回決済が成功していない場合は会員登録しない
        if (session.payment_status !== 'paid') {
          this.logger.warn(
            `[Connect] Subscription checkout payment_status=${session.payment_status} — not activating`,
          );
          return { received: true };
        }

        const memberId = session.metadata?.memberId;
        const planId = session.metadata?.planId;
        const tenantId = session.metadata?.tenantId;
        const subscriptionId = session.subscription;
        const customerId = session.customer;

        if (memberId && planId && tenantId && subscriptionId) {
          // 連携先アカウントのサブスク明細を取得してperiod_endを確認
          const tenant = await this.prisma.tenant.findFirst({
            where: { id: tenantId, stripeAccountId: accountId },
            select: {
              id: true,
              lineChannelAccessToken: true,
              subscriptionNotifyEnabled: true,
              subscriptionNotifyTemplate: true,
            },
          });
          if (tenant) {
            // ② 既存のStripeサブスクリプションが異なるIDなら旧サブスクをキャンセル（二重課金防止）
            const existingSub = await this.prisma.memberSubscription.findUnique({
              where: { memberId_planId: { memberId, planId } },
              select: { stripeSubscriptionId: true, joinNotifiedAt: true },
            });
            if (
              existingSub?.stripeSubscriptionId &&
              existingSub.stripeSubscriptionId !== subscriptionId
            ) {
              try {
                await this.stripe.cancelSubscription(accountId, existingSub.stripeSubscriptionId);
                this.logger.warn(
                  `[Connect] Cancelled duplicate subscription: old=${existingSub.stripeSubscriptionId} new=${subscriptionId}`,
                );
              } catch (err: unknown) {
                this.logger.error(
                  `[Connect] Failed to cancel old subscription ${existingSub.stripeSubscriptionId}`,
                  err,
                );
              }
            }

            await this.prisma.memberSubscription.upsert({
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
              },
            });
            this.logger.log(
              `[Connect] Member subscription activated: tenant=${tenantId} member=${memberId} plan=${planId}`,
            );

            // サブスクリプション加入完了LINE通知（初回のみ・失敗しても決済に影響させない）
            const isFirstActivation = !existingSub || existingSub.joinNotifiedAt === null;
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
                  this.logger.log(`[SubNotify] 加入完了通知送信 member=${memberId}`);
                }
              } catch (notifyErr) {
                // 通知失敗は決済処理に影響させない
                this.logger.error(`[SubNotify] 通知失敗 member=${memberId}: ${notifyErr}`);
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
          }
        }
      }
    }

    // ─── サブスク更新・ステータス変更 ────────────────────────────────────────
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
        await this.prisma.memberSubscription.updateMany({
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
      await this.prisma.memberSubscription.updateMany({
        where: { stripeSubscriptionId: sub.id },
        data: { status: 'cancelled', cancelledAt: new Date() },
      });
      this.logger.log(`[Connect] Member subscription deleted: sub=${sub.id}`);
    }

    // invoice.payment_failed: past_due に遷移（subscription.updated でも来るが念のため）
    if (event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as {
        subscription?: string | null;
      };
      if (invoice.subscription) {
        await this.prisma.memberSubscription.updateMany({
          where: { stripeSubscriptionId: invoice.subscription, status: 'active' },
          data: { status: 'past_due' },
        });
        this.logger.warn(`[Connect] Invoice payment failed: sub=${invoice.subscription}`);
      }
    }

    // ③ invoice.paid: 支払い失敗後の自動リトライ成功・月額更新時に会員資格を復旧
    // customer.subscription.updated と到着順が前後しても、両方で active への復旧を保証する
    if (event.type === 'invoice.paid') {
      const invoice = event.data.object as {
        subscription?: string | null;
        billing_reason?: string | null;
      };
      if (invoice.subscription) {
        await this.prisma.memberSubscription.updateMany({
          where: {
            stripeSubscriptionId: invoice.subscription,
            status: { in: ['past_due', 'incomplete'] },
          },
          data: { status: 'active' },
        });
        this.logger.log(`[Connect] Invoice paid, subscription restored: sub=${invoice.subscription}`);
      }
    }

    return { received: true };
  }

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

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as {
        metadata?: Record<string, string> | null;
        payment_intent?: string | null;
        id: string;
      };
      const reservationId = session.metadata?.reservationId;
      const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (reservationId && uuidRe.test(reservationId)) {
        await this.prisma.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId,
            status: ReservationStatus.waiting_payment,
          },
          data: {
            status: ReservationStatus.reserved,
            paidAt: new Date(),
            paymentStatus: 'paid',
            stripePaymentIntentId: session.payment_intent ?? session.id,
          },
        });

        const sessionObj = event.data.object as { amount_total?: number | null };
        await this.sendPaymentNotifyIfEnabled(reservationId, tenantId, sessionObj.amount_total).catch(
          err => this.logger.error(`[Direct] Payment notify failed res=${reservationId}`, err),
        );
      }
    }

    // 決済画面を開いたまま離脱し、Stripeのチェックアウトセッション自体が
    // 期限切れになった場合は、確保していた枠を解放する。
    // completed/expiredはStripe側で排他なので、支払済みの予約を誤って
    // キャンセルしてしまう競合は起きない。
    if (event.type === 'checkout.session.expired') {
      const session = event.data.object as {
        metadata?: Record<string, string> | null;
      };
      const reservationId = session.metadata?.reservationId;
      const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (reservationId && uuidRe.test(reservationId)) {
        await this.prisma.reservation.updateMany({
          where: {
            id: reservationId,
            tenantId,
            status: ReservationStatus.waiting_payment,
          },
          data: { status: ReservationStatus.cancelled, paymentStatus: 'expired' },
        });
      }
    }

    return { received: true };
  }

  // ─── 決済完了通知（Connect/Direct 共通） ────────────────────────────────────
  private async sendPaymentNotifyIfEnabled(
    reservationId: string,
    tenantId: string,
    amountTotal: number | null | undefined,
  ): Promise<void> {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, tenantId },
      select: { id: true, paymentNotifiedAt: true, memberId: true, eventId: true },
    });
    if (!reservation || reservation.paymentNotifiedAt) return;

    const [event, member, tenant] = await Promise.all([
      this.prisma.event.findUnique({
        where: { id: reservation.eventId },
        select: { title: true, paymentNotifyEnabled: true, paymentNotifyTemplate: true },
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

    try {
      await this.lineMessaging.sendPaymentComplete(
        tenant.lineChannelAccessToken,
        member.lineUserId,
        event.title,
        amountTotal ?? 0,
        event.paymentNotifyTemplate,
      );
      await this.prisma.reservation.update({
        where: { id: reservationId },
        data: { paymentNotifiedAt: new Date(), paymentNotifyRetryAt: null },
      });
    } catch (err) {
      this.logger.error(`[PaymentNotify] LINE送信失敗 res=${reservationId}`, err);
      // 5分後にリトライをスケジュール（retryCount=0 → 初回失敗）
      const retryAt = new Date(Date.now() + 5 * 60 * 1000);
      await this.prisma.reservation.update({
        where: { id: reservationId },
        data: {
          paymentNotifyRetryCount: { increment: 1 },
          paymentNotifyRetryAt: retryAt,
        },
      });
      throw err;
    }
  }
}
