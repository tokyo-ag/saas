import {
  Controller, Get, Post, Param, UseGuards,
  BadRequestException, NotFoundException, Logger,
} from '@nestjs/common';
import { StripeService } from '../stripe/stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppFeeService } from '../app-fee/app-fee.service';
import { LiffGuard } from '../auth/liff.guard';
import { LiffUser } from '../auth/liff-user.decorator';

@Controller('liff/:tenantId/subscriptions')
@UseGuards(LiffGuard)
export class SubscriptionLiffController {
  private readonly logger = new Logger(SubscriptionLiffController.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
    private readonly appFee: AppFeeService,
  ) {}

  private async resolveMember(tenantId: string, lineUserId: string) {
    const member = await this.prisma.member.findUnique({
      where: { tenantId_lineUserId: { tenantId, lineUserId } },
      select: { id: true, lineDisplayName: true, gender: true },
    });
    if (!member) throw new BadRequestException('メンバー情報が見つかりません。');
    return member;
  }

  // ─── プラン一覧と自分のサブスク状態 ───────────────────────────────────────

  @Get()
  async getSubscriptions(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
  ) {
    const member = await this.resolveMember(tenantId, lineUserId);

    const [plans, mySubscriptions] = await Promise.all([
      this.prisma.subscriptionPlan.findMany({
        where: { tenantId, active: true, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.memberSubscription.findMany({
        where: { tenantId, memberId: member.id },
        include: { plan: { select: { name: true } } },
      }),
    ]);

    const memberPricing = mySubscriptions
      .filter(s => s.status === 'active')
      .reduce(
        (acc, s) => {
          const plan = plans.find(p => p.id === s.planId);
          if (plan?.memberEventPriceMale != null)
            acc.priceMale = acc.priceMale == null ? plan.memberEventPriceMale : Math.min(acc.priceMale, plan.memberEventPriceMale);
          if (plan?.memberEventPriceFemale != null)
            acc.priceFemale = acc.priceFemale == null ? plan.memberEventPriceFemale : Math.min(acc.priceFemale, plan.memberEventPriceFemale);
          return acc;
        },
        {} as { priceMale?: number; priceFemale?: number },
      );

    return {
      plans: plans.map(p => ({
        id: p.id,
        name: p.name,
        description: p.description,
        monthlyPrice: p.monthlyPrice,
        monthlyPriceMale: p.monthlyPriceMale,
        monthlyPriceFemale: p.monthlyPriceFemale,
        features: p.features,
        memberEventPriceMale: p.memberEventPriceMale,
        memberEventPriceFemale: p.memberEventPriceFemale,
      })),
      mySubscriptions: mySubscriptions.map(s => ({
        id: s.id,
        planId: s.planId,
        planName: s.plan.name,
        status: s.status,
        currentPeriodEnd: s.currentPeriodEnd,
        cancelledAt: s.cancelledAt,
      })),
      activeSubscribedPlanIds: mySubscriptions
        .filter(s => s.status === 'active')
        .map(s => s.planId),
      memberPricing,
      memberGender: member.gender,
    };
  }

  // ─── Checkout セッション作成（加入） ──────────────────────────────────────

  @Post(':planId/checkout')
  async startCheckout(
    @Param('tenantId') tenantId: string,
    @Param('planId') planId: string,
    @LiffUser() lineUserId: string,
  ) {
    const [tenant, plan, member] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { stripeAccountId: true, paymentMode: true },
      }),
      this.prisma.subscriptionPlan.findFirst({
        where: { id: planId, tenantId, active: true, deletedAt: null },
      }),
      this.resolveMember(tenantId, lineUserId),
    ]);

    if (!tenant?.stripeAccountId || tenant.paymentMode !== 'connect')
      throw new BadRequestException('Connect決済が有効になっていません。');
    if (!plan) throw new NotFoundException('プランが見つかりません。');

    // 性別別料金の場合、会員の性別で価格を選択する
    let selectedPriceId: string | null = null;
    if (plan.stripePriceIdMale && plan.stripePriceIdFemale) {
      if (member.gender === '男性') selectedPriceId = plan.stripePriceIdMale;
      else if (member.gender === '女性') selectedPriceId = plan.stripePriceIdFemale;
      else throw new BadRequestException('性別が登録されていません。プロフィールで性別を登録してから加入してください。');
    } else {
      selectedPriceId = plan.stripePriceId;
    }
    if (!selectedPriceId)
      throw new BadRequestException('このプランはまだ準備中です。');

    // E-03: SELECT FOR UPDATE で並行Checkout生成による二重契約を防止する
    // $transaction 内でロック取得後に再確認し、問題なければ Stripe Checkout を生成する
    let sessionUrl: string;
    await this.prisma.$transaction(async (tx) => {
      // advisory lock: member × plan の組み合わせをロック
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${member.id}:${planId}`}))`;

      const existing = await tx.memberSubscription.findFirst({
        where: { memberId: member.id, planId, status: { in: ['active', 'past_due', 'incomplete'] } },
      });
      if (existing) throw new BadRequestException('既にこのプランに加入しています。');

      const feeConfig = await this.appFee.getEffectiveFeeConfig(tenantId, 'subscription');
      const applicationFeePercent = feeConfig.enabled ? feeConfig.feeRate : undefined;

      const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
      const sess = await this.stripe.createSubscriptionCheckoutSession(
        tenant.stripeAccountId!,
        {
          priceId: selectedPriceId!,
          memberId: member.id,
          planId: plan.id,
          tenantId,
          successUrl: `${frontendUrl}/liff/${tenantId}/subscriptions?success=1`,
          cancelUrl: `${frontendUrl}/liff/${tenantId}/subscriptions`,
          applicationFeePercent,
        },
      );
      if (!sess.url) throw new BadRequestException('Checkoutセッションの作成に失敗しました。');
      sessionUrl = sess.url;
    });

    this.logger.log(`Subscription checkout: tenant=${tenantId} member=${member.id} plan=${planId}`);
    return { url: sessionUrl! };
  }

  // ─── 解約 ─────────────────────────────────────────────────────────────────

  @Post(':planId/cancel')
  async cancelSubscription(
    @Param('tenantId') tenantId: string,
    @Param('planId') planId: string,
    @LiffUser() lineUserId: string,
  ) {
    const member = await this.resolveMember(tenantId, lineUserId);

    const sub = await this.prisma.memberSubscription.findFirst({
      where: {
        memberId: member.id,
        planId,
        tenantId,
        status: { in: ['active', 'past_due'] },
      },
    });
    if (!sub) throw new NotFoundException('有効なサブスクリプションが見つかりません。');

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true },
    });

    if (sub.stripeSubscriptionId && tenant?.stripeAccountId) {
      try {
        await this.stripe.cancelSubscription(tenant.stripeAccountId, sub.stripeSubscriptionId);
      } catch (err: unknown) {
        this.logger.error(`Stripe cancel failed: sub=${sub.stripeSubscriptionId}`, err);
        throw new BadRequestException('解約処理に失敗しました。しばらく経ってから再試行してください。');
      }
    }

    await this.prisma.memberSubscription.update({
      where: { id: sub.id },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });

    this.logger.log(`Subscription cancelled: tenant=${tenantId} member=${member.id} plan=${planId}`);
    return { success: true };
  }
}
