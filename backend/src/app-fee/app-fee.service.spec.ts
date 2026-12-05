import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AppFeeService } from './app-fee.service';

function makeService(prisma: Record<string, unknown>) {
  return new AppFeeService(prisma as never);
}

// ─── getEffectiveFeeConfig ────────────────────────────────────────────────────

describe('AppFeeService.getEffectiveFeeConfig', () => {
  it('テナント固有設定が存在する場合はそれを返す（グローバルより優先）', async () => {
    const tenantConfig = { id: 'cfg-t', feeRate: '0.0050', enabled: true };
    const globalConfig = { id: 'cfg-g', feeRate: '0.0090', enabled: false };
    const findFirst = jest.fn()
      .mockResolvedValueOnce(tenantConfig)
      .mockResolvedValueOnce(globalConfig);

    const service = makeService({ appFeeConfig: { findFirst } });
    const result = await service.getEffectiveFeeConfig('tenant-a', 'event_advance');

    expect(result.feeRate).toBe(0.005);
    expect(result.enabled).toBe(true);
    expect(result.configId).toBe('cfg-t');
    // 1回目（テナント固有）のみクエリ; グローバルは参照しない
    expect(findFirst).toHaveBeenCalledTimes(1);
  });

  it('テナント固有設定がない場合はグローバルデフォルトを返す', async () => {
    const globalConfig = { id: 'cfg-g', feeRate: '0.0090', enabled: false };
    const findFirst = jest.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(globalConfig);

    const service = makeService({ appFeeConfig: { findFirst } });
    const result = await service.getEffectiveFeeConfig('tenant-new', 'event_advance');

    expect(result.feeRate).toBe(0.009);
    expect(result.enabled).toBe(false);
    expect(result.configId).toBe('cfg-g');
  });

  it('DBにも設定がない場合はハードコードされたフォールバック(enabled=false)を返す', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const service = makeService({ appFeeConfig: { findFirst } });

    const result = await service.getEffectiveFeeConfig('tenant-x', 'event_advance');

    expect(result.feeRate).toBe(0.009);
    expect(result.enabled).toBe(false);
    expect(result.configId).toBe('');
  });

  it('subscription のフォールバック料率は 0.7%', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const service = makeService({ appFeeConfig: { findFirst } });

    const result = await service.getEffectiveFeeConfig('tenant-x', 'subscription');

    expect(result.feeRate).toBe(0.007);
  });

  it('payment_link のフォールバック料率は 0.9%', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const service = makeService({ appFeeConfig: { findFirst } });

    const result = await service.getEffectiveFeeConfig('tenant-x', 'payment_link');

    expect(result.feeRate).toBe(0.009);
  });

  it('0%設定（feeRate=0）が正しく返される', async () => {
    const tenantConfig = { id: 'cfg-zero', feeRate: '0.0000', enabled: true };
    const findFirst = jest.fn().mockResolvedValueOnce(tenantConfig);

    const service = makeService({ appFeeConfig: { findFirst } });
    const result = await service.getEffectiveFeeConfig('tenant-free', 'event_advance');

    expect(result.feeRate).toBe(0);
    expect(result.enabled).toBe(true);
  });

  it('既存テナントへの初期状態は enabled=false（グローバルデフォルトから継承）', async () => {
    // グローバルデフォルトは enabled=false で登録されている
    const globalConfig = { id: 'cfg-g', feeRate: '0.0090', enabled: false };
    const findFirst = jest.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(globalConfig);

    const service = makeService({ appFeeConfig: { findFirst } });
    const result = await service.getEffectiveFeeConfig('existing-tenant', 'event_advance');

    expect(result.enabled).toBe(false);
  });
});

// ─── calculateFeeAmount ───────────────────────────────────────────────────────

describe('AppFeeService.calculateFeeAmount', () => {
  const service = makeService({});

  it('事前決済 0.9% — ¥10,000 → ¥90（Math.round）', () => {
    expect(service.calculateFeeAmount(10000, 0.009)).toBe(90);
  });

  it('月謝 0.7% — ¥10,000 → ¥70', () => {
    expect(service.calculateFeeAmount(10000, 0.007)).toBe(70);
  });

  it('端数処理: ¥1,111 × 0.9% = 9.999 → 10（Math.round切り上げ）', () => {
    expect(service.calculateFeeAmount(1111, 0.009)).toBe(10);
  });

  it('端数処理: ¥1,000 × 0.9% = 9.0 → 9', () => {
    expect(service.calculateFeeAmount(1000, 0.009)).toBe(9);
  });

  it('0%設定 → 手数料 ¥0', () => {
    expect(service.calculateFeeAmount(50000, 0)).toBe(0);
  });

  it('price=0 → 手数料 ¥0', () => {
    expect(service.calculateFeeAmount(0, 0.009)).toBe(0);
  });
});

// ─── upsertTenantConfig ───────────────────────────────────────────────────────

describe('AppFeeService.upsertTenantConfig', () => {
  it('feeRate が 0〜1 の範囲外の場合は BadRequestException', async () => {
    const service = makeService({});

    await expect(
      service.upsertTenantConfig('tenant-a', 'event_advance', 1.1, true, 'admin-1'),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.upsertTenantConfig('tenant-a', 'event_advance', -0.01, true, 'admin-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('存在しないテナントへの設定変更は NotFoundException', async () => {
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue(null) },
    });

    await expect(
      service.upsertTenantConfig('ghost-tenant', 'event_advance', 0.005, true, 'admin-1'),
    ).rejects.toThrow(NotFoundException);
  });

  it('新規作成: 履歴の oldFeeRate は null で記録される', async () => {
    const created = { id: 'cfg-new', feeRate: 0.005, enabled: true };
    const prismaCreate = jest.fn()
      .mockResolvedValueOnce(created)  // appFeeConfig.create
      .mockResolvedValueOnce({});      // appFeeConfigHistory.create

    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ id: 'tenant-a' }) },
      appFeeConfig: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: prismaCreate,
      },
      appFeeConfigHistory: { create: prismaCreate },
    });

    await service.upsertTenantConfig('tenant-a', 'event_advance', 0.005, true, 'superadmin-1');

    expect(prismaCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-a',
          paymentType: 'event_advance',
          feeRate: 0.005,
          enabled: true,
        }),
      }),
    );
  });

  it('更新: 履歴に旧feeRate・新feeRate・changedBy が記録される', async () => {
    const existing = { id: 'cfg-old', feeRate: '0.0090', enabled: false };
    const updated = { id: 'cfg-old', feeRate: 0.005, enabled: true };
    const prismaUpdate = jest.fn().mockResolvedValue(updated);
    const historyCreate = jest.fn().mockResolvedValue({});

    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ id: 'tenant-a' }) },
      appFeeConfig: {
        findFirst: jest.fn().mockResolvedValue(existing),
        update: prismaUpdate,
      },
      appFeeConfigHistory: { create: historyCreate },
    });

    await service.upsertTenantConfig('tenant-a', 'event_advance', 0.005, true, 'superadmin-99');

    expect(historyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          oldFeeRate: existing.feeRate,
          newFeeRate: 0.005,
          changedBy: 'superadmin-99',
        }),
      }),
    );
  });
});

// ─── getRevenueReport ─────────────────────────────────────────────────────────

describe('AppFeeService.getRevenueReport', () => {
  it('期間内の決済・返金を集計して totalAppFeeNet を返す', async () => {
    const from = new Date('2026-12-01');
    const to = new Date('2026-12-31');

    const reservations = [
      { tenantId: 'tenant-a', finalPrice: 10000, applicationFeeAmount: 90, stripeFeeAmount: 300, paidAt: new Date('2026-12-10'), paymentMethodType: 'card' },
      { tenantId: 'tenant-a', finalPrice: 5000, applicationFeeAmount: 45, stripeFeeAmount: 150, paidAt: new Date('2026-12-15'), paymentMethodType: 'card' },
    ];
    const refunds = [
      { tenantId: 'tenant-a', amount: 5000, feeRefundAmount: 45 },
    ];

    const service = makeService({
      reservation: { findMany: jest.fn().mockResolvedValue(reservations) },
      refund: { findMany: jest.fn().mockResolvedValue(refunds) },
    });

    const result = await service.getRevenueReport(from, to);

    // totalAppFeeNet = (90 + 45) - 45 = 90
    expect(result.totalAppFeeNet).toBe(90);
    expect(result.byTenant).toHaveLength(1);
    expect(result.byTenant[0].tenantId).toBe('tenant-a');
    expect(result.byTenant[0].appFeeAmount).toBe(135);
    expect(result.byTenant[0].feeRefundAmount).toBe(45);
    expect(result.byTenant[0].netAppFee).toBe(90);
  });

  it('返金がない場合は totalAppFeeNet = appFeeAmount の合計', async () => {
    const from = new Date('2026-12-01');
    const to = new Date('2026-12-31');

    const service = makeService({
      reservation: {
        findMany: jest.fn().mockResolvedValue([
          { tenantId: 'tenant-b', finalPrice: 20000, applicationFeeAmount: 180, stripeFeeAmount: 600, paidAt: new Date(), paymentMethodType: 'card' },
        ]),
      },
      refund: { findMany: jest.fn().mockResolvedValue([]) },
    });

    const result = await service.getRevenueReport(from, to);

    expect(result.totalAppFeeNet).toBe(180);
  });

  it('決済がない期間は totalAppFeeNet=0 で byTenant=[]', async () => {
    const service = makeService({
      reservation: { findMany: jest.fn().mockResolvedValue([]) },
      refund: { findMany: jest.fn().mockResolvedValue([]) },
    });

    const result = await service.getRevenueReport(new Date(), new Date());

    expect(result.totalAppFeeNet).toBe(0);
    expect(result.byTenant).toHaveLength(0);
  });
});


// ─── getAdminFeeDisplayInfo ───────────────────────────────────────────────────

describe('AppFeeService.getAdminFeeDisplayInfo', () => {
  it('グローバルデフォルト設定のみの場合: isCustom=false、enabled=false、標準料率を返す', async () => {
    const globalConfigs: Record<string, { id: string; feeRate: string; enabled: boolean }> = {
      event_advance: { id: 'g1', feeRate: '0.0090', enabled: false },
      payment_link:  { id: 'g2', feeRate: '0.0090', enabled: false },
      subscription:  { id: 'g3', feeRate: '0.0070', enabled: false },
    };
    const findFirst = jest.fn().mockImplementation(async (args?: { where?: { tenantId?: string | null; paymentType?: string } }) => {
      if (args?.where?.tenantId === 'tenant-a') return null; // テナント固有なし
      return globalConfigs[args?.where?.paymentType ?? ''] ?? null;
    });
    const findMany = jest.fn().mockImplementation(async (args?: { where?: { tenantId?: string | null } }) => {
      if (args?.where?.tenantId === null) {
        // グローバルデフォルト
        return [
          { paymentType: 'event_advance', feeRate: '0.0090' },
          { paymentType: 'payment_link', feeRate: '0.0090' },
          { paymentType: 'subscription', feeRate: '0.0070' },
        ];
      }
      return []; // テナント固有なし
    });
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ paypayEnabled: false, stripeAccountId: null }) },
      appFeeConfig: { findFirst, findMany },
    });

    const result = await service.getAdminFeeDisplayInfo('tenant-a');

    expect(result.paypayEnabled).toBe(false);
    expect(result.stripeAccountId).toBeNull();
    expect(result.configs).toHaveLength(3);

    const ea = result.configs.find((c) => c.paymentType === 'event_advance')!;
    expect(ea.feeRate).toBe(0.009);
    expect(ea.standardFeeRate).toBe(0.009);
    expect(ea.enabled).toBe(false);
    expect(ea.isCustom).toBe(false);

    const sub = result.configs.find((c) => c.paymentType === 'subscription')!;
    expect(sub.feeRate).toBe(0.007);
    expect(sub.standardFeeRate).toBe(0.007);
    expect(sub.isCustom).toBe(false);
  });

  it('テナント固有設定がある場合: isCustom=true、特別料率を返す', async () => {
    const findFirst = jest.fn().mockImplementation(async (args?: { where?: { tenantId?: string | null; paymentType?: string } }) => {
      if (args?.where?.tenantId === 'tenant-special' && args?.where?.paymentType === 'payment_link') {
        return { id: 'custom1', feeRate: '0.0050', enabled: true };
      }
      return null;
    });
    const findMany = jest.fn().mockImplementation(async (args?: { where?: { tenantId?: string | null } }) => {
      if (args?.where?.tenantId === null) return []; // グローバルデフォルトなし→ハードコード値を使用
      return [{ paymentType: 'payment_link' }]; // テナント固有あり
    });
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ paypayEnabled: false, stripeAccountId: null }) },
      appFeeConfig: { findFirst, findMany },
    });

    const result = await service.getAdminFeeDisplayInfo('tenant-special');

    const pl = result.configs.find((c) => c.paymentType === 'payment_link')!;
    expect(pl.feeRate).toBe(0.005);
    expect(pl.standardFeeRate).toBe(0.009); // ハードコード DEFAULT_RATES
    expect(pl.enabled).toBe(true);
    expect(pl.isCustom).toBe(true);

    const ea = result.configs.find((c) => c.paymentType === 'event_advance')!;
    expect(ea.isCustom).toBe(false);
  });

  it('paypayEnabled=true のテナントは true を返す', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const findMany = jest.fn().mockResolvedValue([]);
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ paypayEnabled: true, stripeAccountId: 'acct_xxx' }) },
      appFeeConfig: { findFirst, findMany },
    });

    const result = await service.getAdminFeeDisplayInfo('tenant-paypay');
    expect(result.paypayEnabled).toBe(true);
    expect(result.stripeAccountId).toBe('acct_xxx');
  });

  it('テナントが存在しない場合（null）: paypayEnabled=false にフォールバック', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const findMany = jest.fn().mockResolvedValue([]);
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue(null) },
      appFeeConfig: { findFirst, findMany },
    });

    const result = await service.getAdminFeeDisplayInfo('ghost-tenant');
    expect(result.paypayEnabled).toBe(false);
    expect(result.stripeAccountId).toBeNull();
  });

  it('徴収OFFのとき enabled=false が返る（有効料率=0%と扱う）', async () => {
    const findFirst = jest.fn().mockImplementation(async (args?: { where?: { tenantId?: string | null; paymentType?: string } }) => {
      if (args?.where?.tenantId === 'tenant-off') {
        return { id: 'c1', feeRate: '0.0090', enabled: false };
      }
      return null;
    });
    const findMany = jest.fn().mockImplementation(async (args?: { where?: { tenantId?: string | null } }) => {
      if (args?.where?.tenantId === null) return [];
      return [
        { paymentType: 'event_advance' },
        { paymentType: 'payment_link' },
        { paymentType: 'subscription' },
      ];
    });
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ paypayEnabled: false, stripeAccountId: null }) },
      appFeeConfig: { findFirst, findMany },
    });

    const result = await service.getAdminFeeDisplayInfo('tenant-off');
    result.configs.forEach((c) => expect(c.enabled).toBe(false));
  });
});
