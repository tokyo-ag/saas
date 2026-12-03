import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StripeService } from '../stripe/stripe.service';

export class CreatePaymentLinkDto {
  label: string;
  amount: number;
}

@Injectable()
export class ComiuPayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
  ) {}

  async listLinks(tenantId: string) {
    return this.prisma.paymentLink.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createLink(tenantId: string, dto: CreatePaymentLinkDto) {
    if (!dto.label?.trim()) {
      throw new BadRequestException('ラベルを入力してください');
    }
    if (!dto.amount || dto.amount < 1) {
      throw new BadRequestException('金額は1円以上を入力してください');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true },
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

    const link = await this.stripe.createConnectPaymentLink(tenant.stripeAccountId, {
      label: dto.label.trim(),
      amount: dto.amount,
      tenantId,
    });

    return this.prisma.paymentLink.create({
      data: {
        tenantId,
        label: dto.label.trim(),
        amount: dto.amount,
        stripePaymentLinkId: link.id,
        url: link.url,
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
}
