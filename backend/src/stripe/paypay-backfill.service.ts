import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StripeService } from './stripe.service';

/**
 * アプリ起動時に、Connect連携済み+Pro+paypayWanted=true の全テナントに
 * paypay_payments capability をリクエストする（未申請・inactive 両対応）。
 * 申請失敗はログのみ。カード決済には影響しない。
 */
@Injectable()
export class PaypayBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PaypayBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
  ) {}

  async onApplicationBootstrap() {
    try {
      const tenants = await this.prisma.tenant.findMany({
        where: {
          plan: 'pro',
          paypayWanted: true,
          paypayEnabled: true,
          stripeAccountId: { not: null },
          deletedAt: null,
        },
        select: { id: true, stripeAccountId: true },
      });

      if (tenants.length === 0) return;

      this.logger.log(`PayPay capability backfill: ${tenants.length} tenants`);

      for (const t of tenants) {
        const accountId = t.stripeAccountId!;
        try {
          // 既にactiveなら何もしない
          const caps = await this.stripe.getConnectAccountCapabilities(accountId);
          const status = (caps as Record<string, string>)['paypay_payments'];
          if (status === 'active') continue;

          await this.stripe.requestPaypayCapability(accountId);
          this.logger.log(`Requested paypay_payments for tenant=${t.id} account=${accountId}`);
        } catch (e) {
          this.logger.warn(`PayPay backfill failed: tenant=${t.id} account=${accountId}: ${e}`);
        }
      }
    } catch (e) {
      this.logger.warn(`PayPay backfill skipped: ${e}`);
    }
  }
}
