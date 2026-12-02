import {
  Controller,
  Post,
  Param,
  Headers,
  Req,
  HttpCode,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import Stripe from 'stripe';
import { Plan, ReservationStatus } from '@prisma/client';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';

type StripeEvent = ReturnType<StripeService['constructEvent']>;

@Controller('stripe-webhook')
export class StripeWebhookController {
  private readonly logger = new Logger(StripeWebhookController.name);

  constructor(
    private stripe: StripeService,
    private prisma: PrismaService,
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
            stripePaymentIntentId: session.payment_intent ?? session.id,
          },
        });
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
          data: { status: ReservationStatus.cancelled },
        });
      }
    }

    return { received: true };
  }
}
