import { Injectable, BadRequestException, ForbiddenException } from '@nestjs/common';
import { IsString, IsNotEmpty, IsInt, Min, MaxLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { StripeService } from '../stripe/stripe.service';
import { AppFeeService } from '../app-fee/app-fee.service';

export class CreatePaymentLinkDto {
  @IsString()
  @IsNotEmpty({ message: 'ラベルを入力してください' })
  @MaxLength(50)
  label: string;

  @IsInt()
  @Min(100, { message: '金額は100円以上を入力してください' })
  amount: number;
}

@Injectable()
export class ComiuPayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
    private readonly appFee: AppFeeService,
  ) {}

  private async assertPro(tenantId: string): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: true } });
    if (tenant?.plan === 'free' || !tenant?.plan) {
      throw new ForbiddenException('COMIU PAYはPROプランでご利用いただけます');
    }
  }

  async listLinks(tenantId: string) {
    await this.assertPro(tenantId);
    return this.prisma.paymentLink.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createLink(tenantId: string, dto: CreatePaymentLinkDto) {
    await this.assertPro(tenantId);
    if (!dto.label?.trim()) {
      throw new BadRequestException('ラベルを入力してください');
    }
    if (!dto.amount || dto.amount < 100) {
      throw new BadRequestException('金額は100円以上を入力してください');
    }
    if (dto.amount % 100 !== 0) {
      throw new BadRequestException('金額は100円単位で入力してください');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true, paypayEnabled: true, paypayWanted: true, plan: true },
    });

    if (!tenant?.stripeAccountId) {
      throw new BadRequestException(
        'Stripe Connect未連携です。設定 → Stripe決済でConnect連携を完了してください。',
      );
    }

    const account = await this.stripe.getConnectAccount(tenant.stripeAccountId);
    if (!account.charges_enabled || !account.payouts_enabled) {
      throw new BadRequestException(
        'Stripeアカウントの審査が完了していません。審査完了後に決済リンクを発行できます。',
      );
    }

    // Application Fee設定を取得
    const feeConfig = await this.appFee.getEffectiveFeeConfig(tenantId, 'payment_link');
    const applicationFeeAmount = feeConfig.enabled
      ? this.appFee.calculateFeeAmount(dto.amount, feeConfig.feeRate)
      : undefined;

    // PayPay対応: PROプラン + Connect連携済み + スーパー管理者許可 + 団体希望
    // capabilityが未有効でもStripe側エラーになるだけなのでcard-onlyにフォールバック
    const wantPaypay = tenant.plan === 'pro' && tenant.paypayEnabled && tenant.paypayWanted;
    const stripeAccountId = tenant.stripeAccountId!;
    const linkOpts = { label: dto.label.trim(), amount: dto.amount, tenantId, applicationFeeAmount };
    const link = wantPaypay
      ? await this.stripe.createConnectPaymentLink(stripeAccountId, {
          ...linkOpts,
          paymentMethodTypes: ['card', 'paypay'],
        }).catch(() =>
          this.stripe.createConnectPaymentLink(stripeAccountId, linkOpts),
        )
      : await this.stripe.createConnectPaymentLink(stripeAccountId, linkOpts);

    return this.prisma.paymentLink.create({
      data: {
        tenantId,
        label: dto.label.trim(),
        amount: dto.amount,
        stripePaymentLinkId: link.id,
        url: link.url,
        applicationFeeAmount: applicationFeeAmount ?? null,
        applicationFeeRate: feeConfig.enabled ? feeConfig.feeRate : null,
      },
    });
  }

  async deactivateLink(tenantId: string, linkId: string) {
    const link = await this.prisma.paymentLink.findFirst({
      where: { id: linkId, tenantId },
    });
    if (!link) throw new BadRequestException('リンクが見つかりません');

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true },
    });

    if (tenant?.stripeAccountId) {
      await this.stripe.deactivateConnectPaymentLink(
        tenant.stripeAccountId,
        link.stripePaymentLinkId,
      );
    }

    return this.prisma.paymentLink.update({
      where: { id: linkId },
      data: { active: false },
    });
  }

  async listPayments(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true },
    });

    if (!tenant?.stripeAccountId) return { payments: [], total: 0 };

    const dbLinks = await this.prisma.paymentLink.findMany({
      where: { tenantId },
      select: { stripePaymentLinkId: true, label: true },
    });
    if (dbLinks.length === 0) return { payments: [], total: 0 };

    const linkIdSet = new Set(dbLinks.map((l) => l.stripePaymentLinkId));
    const linkLabelMap = new Map(dbLinks.map((l) => [l.stripePaymentLinkId, l.label]));

    const charges = await this.stripe.listConnectCharges(tenant.stripeAccountId, 50);

    const payments = charges.data
      .filter((c) => {
        const paymentLink = (c as unknown as { payment_link?: string | null }).payment_link;
        return c.paid && !c.refunded && paymentLink != null && linkIdSet.has(paymentLink);
      })
      .map((c) => {
        const paymentLink = (c as unknown as { payment_link?: string }).payment_link ?? '';
        return {
          id: c.id,
          amount: c.amount,
          description: linkLabelMap.get(paymentLink) ?? '',
          createdAt: new Date(c.created * 1000).toISOString(),
          status: c.status,
          receiptUrl: c.receipt_url,
        };
      });

    const total = payments.reduce((sum, p) => sum + p.amount, 0);
    return { payments, total };
  }

  async feeSummary(tenantId: string) {
    const [reservations, refunds] = await Promise.all([
      this.prisma.reservation.findMany({
        where: {
          tenantId,
          applicationFeeAmount: { not: null },
          status: { in: ['reserved', 'attended', 'cancelled'] },
        },
        select: {
          applicationFeeAmount: true,
          stripeFeeAmount: true,
          finalPrice: true,
        },
      }),
      this.prisma.refund.findMany({
        where: { tenantId, feeRefundAmount: { not: null } },
        select: { feeRefundAmount: true, amount: true },
      }),
    ]);

    const totalApplicationFee = reservations.reduce((s, r) => s + (r.applicationFeeAmount ?? 0), 0);
    const totalStripeFee = reservations.reduce((s, r) => s + (r.stripeFeeAmount ?? 0), 0);
    const totalGross = reservations.reduce((s, r) => s + (r.finalPrice ?? 0), 0);
    const totalRefund = refunds.reduce((s, r) => s + (r.amount ?? 0), 0);
    const totalFeeRefund = refunds.reduce((s, r) => s + (r.feeRefundAmount ?? 0), 0);
    // 純受取額 = 決済総額 - Stripe手数料 - COMIU手数料 - 返金額 + COMIU手数料返還額
    const netReceived = totalGross - totalStripeFee - totalApplicationFee - totalRefund + totalFeeRefund;

    return {
      totalGross,
      totalStripeFee,
      totalApplicationFee,
      totalRefund,
      totalFeeRefund,
      netReceived,
    };
  }
}
