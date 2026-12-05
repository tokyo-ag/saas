import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type PaymentType = 'event_advance' | 'payment_link' | 'subscription';

export interface FeeConfig {
  feeRate: number;
  enabled: boolean;
  configId: string;
}

const DEFAULT_RATES: Record<PaymentType, number> = {
  event_advance: 0.009,
  payment_link: 0.009,
  subscription: 0.007,
};

@Injectable()
export class AppFeeService {
  private readonly logger = new Logger(AppFeeService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getEffectiveFeeConfig(tenantId: string, paymentType: PaymentType): Promise<FeeConfig> {
    // 1. テナント固有設定
    const tenantConfig = await this.prisma.appFeeConfig.findFirst({
      where: { tenantId, paymentType },
    });
    if (tenantConfig) {
      return {
        feeRate: Number(tenantConfig.feeRate),
        enabled: tenantConfig.enabled,
        configId: tenantConfig.id,
      };
    }

    // 2. グローバルデフォルト
    const defaultConfig = await this.prisma.appFeeConfig.findFirst({
      where: { tenantId: null, paymentType },
    });
    if (defaultConfig) {
      return {
        feeRate: Number(defaultConfig.feeRate),
        enabled: defaultConfig.enabled,
        configId: defaultConfig.id,
      };
    }

    // 3. ハードコードされたフォールバック（DBにデフォルト行がない場合）
    this.logger.warn(`AppFeeConfig not found for paymentType=${paymentType}, using hardcoded default`);
    return { feeRate: DEFAULT_RATES[paymentType], enabled: false, configId: '' };
  }

  calculateFeeAmount(price: number, feeRate: number): number {
    return Math.round(price * feeRate);
  }

  // ─── スーパー管理: 設定一覧 ───────────────────────────────────────────────

  async listAllConfigs() {
    const configs = await this.prisma.appFeeConfig.findMany({
      include: { tenant: { select: { id: true, name: true } } },
      orderBy: [{ tenantId: 'asc' }, { paymentType: 'asc' }],
    });
    return configs.map((c) => ({
      id: c.id,
      tenantId: c.tenantId,
      tenantName: c.tenant?.name ?? null,
      paymentType: c.paymentType,
      feeRate: Number(c.feeRate),
      enabled: c.enabled,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));
  }

  async listTenantConfigs(tenantId: string) {
    const configs = await this.prisma.appFeeConfig.findMany({
      where: { tenantId },
      orderBy: { paymentType: 'asc' },
    });
    return configs.map((c) => ({
      id: c.id,
      paymentType: c.paymentType,
      feeRate: Number(c.feeRate),
      enabled: c.enabled,
    }));
  }

  async upsertTenantConfig(
    tenantId: string,
    paymentType: PaymentType,
    feeRate: number,
    enabled: boolean,
    changedBy: string,
  ) {
    if (feeRate < 0 || feeRate > 1) {
      throw new BadRequestException('feeRateは0〜1の範囲で指定してください');
    }

    // テナントの存在確認
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('テナントが見つかりません');

    const existing = await this.prisma.appFeeConfig.findFirst({
      where: { tenantId, paymentType },
    });

    if (existing) {
      const updated = await this.prisma.appFeeConfig.update({
        where: { id: existing.id },
        data: { feeRate, enabled, updatedAt: new Date() },
      });
      await this.prisma.appFeeConfigHistory.create({
        data: {
          configId: existing.id,
          tenantId,
          paymentType,
          oldFeeRate: existing.feeRate,
          newFeeRate: feeRate,
          oldEnabled: existing.enabled,
          newEnabled: enabled,
          changedBy,
        },
      });
      return updated;
    } else {
      const created = await this.prisma.appFeeConfig.create({
        data: { tenantId, paymentType, feeRate, enabled },
      });
      await this.prisma.appFeeConfigHistory.create({
        data: {
          configId: created.id,
          tenantId,
          paymentType,
          oldFeeRate: null,
          newFeeRate: feeRate,
          oldEnabled: null,
          newEnabled: enabled,
          changedBy,
        },
      });
      return created;
    }
  }

  // ─── 管理画面: テナントの手数料表示情報 ─────────────────────────────────────

  async getAdminFeeDisplayInfo(tenantId: string): Promise<{
    paypayEnabled: boolean;
    paypayWanted: boolean;
    stripeAccountId: string | null;
    configs: Array<{
      paymentType: PaymentType;
      feeRate: number;
      standardFeeRate: number;
      enabled: boolean;
      isCustom: boolean;
    }>;
  }> {
    const paymentTypes: PaymentType[] = ['event_advance', 'payment_link', 'subscription'];

    const [tenant, tenantSpecificConfigs, globalConfigRows] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { paypayEnabled: true, paypayWanted: true, stripeAccountId: true },
      }),
      this.prisma.appFeeConfig.findMany({
        where: { tenantId },
        select: { paymentType: true },
      }),
      this.prisma.appFeeConfig.findMany({
        where: { tenantId: null },
        select: { paymentType: true, feeRate: true },
      }),
    ]);

    const customTypes = new Set(tenantSpecificConfigs.map((c) => c.paymentType));
    const globalRates = new Map(globalConfigRows.map((c) => [c.paymentType, Number(c.feeRate)]));

    const configs = await Promise.all(
      paymentTypes.map(async (pt) => {
        const effective = await this.getEffectiveFeeConfig(tenantId, pt);
        return {
          paymentType: pt,
          feeRate: effective.feeRate,
          standardFeeRate: globalRates.get(pt) ?? DEFAULT_RATES[pt],
          enabled: effective.enabled,
          isCustom: customTypes.has(pt),
        };
      }),
    );

    return {
      paypayEnabled: tenant?.paypayEnabled ?? false,
      paypayWanted: tenant?.paypayWanted ?? false,
      stripeAccountId: tenant?.stripeAccountId ?? null,
      configs,
    };
  }

  async getConfigHistory(tenantId?: string | null) {
    const histories = await this.prisma.appFeeConfigHistory.findMany({
      where: tenantId !== undefined ? { tenantId } : {},
      orderBy: { changedAt: 'desc' },
      take: 100,
      include: {
        config: {
          include: { tenant: { select: { name: true } } },
        },
      },
    });
    return histories.map((h) => ({
      id: h.id,
      tenantId: h.tenantId,
      tenantName: h.config.tenant?.name ?? null,
      paymentType: h.paymentType,
      oldFeeRate: h.oldFeeRate != null ? Number(h.oldFeeRate) : null,
      newFeeRate: Number(h.newFeeRate),
      oldEnabled: h.oldEnabled,
      newEnabled: h.newEnabled,
      changedBy: h.changedBy,
      changedAt: h.changedAt,
    }));
  }

  // ─── スーパー管理: 収益レポート ──────────────────────────────────────────

  async getRevenueReport(from: Date, to: Date) {
    const reservations = await this.prisma.reservation.findMany({
      where: {
        paidAt: { gte: from, lte: to },
        paymentStatus: 'paid',
        applicationFeeAmount: { not: null },
      },
      select: {
        tenantId: true,
        finalPrice: true,
        applicationFeeAmount: true,
        stripeFeeAmount: true,
        paidAt: true,
        paymentMethodType: true,
      },
    });

    const refunds = await this.prisma.refund.findMany({
      where: {
        refundedAt: { gte: from, lte: to },
        status: 'succeeded',
      },
      select: {
        tenantId: true,
        amount: true,
        feeRefundAmount: true,
      },
    });

    const byTenant = new Map<
      string,
      {
        grossAmount: number;
        stripeFeeAmount: number;
        appFeeAmount: number;
        refundAmount: number;
        feeRefundAmount: number;
        paymentCount: number;
      }
    >();

    for (const r of reservations) {
      const entry = byTenant.get(r.tenantId) ?? {
        grossAmount: 0,
        stripeFeeAmount: 0,
        appFeeAmount: 0,
        refundAmount: 0,
        feeRefundAmount: 0,
        paymentCount: 0,
      };
      entry.grossAmount += r.finalPrice ?? 0;
      entry.stripeFeeAmount += r.stripeFeeAmount ?? 0;
      entry.appFeeAmount += r.applicationFeeAmount ?? 0;
      entry.paymentCount += 1;
      byTenant.set(r.tenantId, entry);
    }

    for (const r of refunds) {
      const entry = byTenant.get(r.tenantId);
      if (entry) {
        entry.refundAmount += r.amount;
        entry.feeRefundAmount += r.feeRefundAmount ?? 0;
      }
    }

    const totalAppFee = Array.from(byTenant.values()).reduce(
      (sum, e) => sum + e.appFeeAmount - e.feeRefundAmount,
      0,
    );

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      totalAppFeeNet: totalAppFee,
      byTenant: Array.from(byTenant.entries()).map(([tenantId, e]) => ({
        tenantId,
        grossAmount: e.grossAmount,
        stripeFeeAmount: e.stripeFeeAmount,
        appFeeAmount: e.appFeeAmount,
        refundAmount: e.refundAmount,
        feeRefundAmount: e.feeRefundAmount,
        netAppFee: e.appFeeAmount - e.feeRefundAmount,
        paymentCount: e.paymentCount,
      })),
    };
  }
}
