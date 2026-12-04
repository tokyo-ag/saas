import { BadRequestException } from '@nestjs/common';
import { ComiuPayService } from './comiu-pay.service';

function makeService(
  prisma: Record<string, unknown>,
  stripe: Record<string, unknown> = {},
) {
  return new ComiuPayService(prisma as never, stripe as never);
}

describe('ComiuPayService.listLinks', () => {
  it('returns payment links for the specified tenant', async () => {
    const links = [
      { id: 'link-1', tenantId: 'tenant-a', label: '参加費', amount: 1500 },
    ];
    const findMany = jest.fn().mockResolvedValue(links);
    const service = makeService({ paymentLink: { findMany } });

    const result = await service.listLinks('tenant-a');

    expect(result).toBe(links);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 'tenant-a' } }),
    );
  });
});

describe('ComiuPayService.createLink', () => {
  it('rejects empty label', async () => {
    const service = makeService({ tenant: { findUnique: jest.fn() } });
    await expect(
      service.createLink('tenant-a', { label: '  ', amount: 1500 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects amount less than 1', async () => {
    const service = makeService({ tenant: { findUnique: jest.fn() } });
    await expect(
      service.createLink('tenant-a', { label: '参加費', amount: 0 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects when tenant has no stripeAccountId (Connect未連携)', async () => {
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: null }) },
    });
    await expect(
      service.createLink('tenant-a', { label: '参加費', amount: 1500 }),
    ).rejects.toThrow('Connect未連携');
  });

  it('rejects when Connect account audit is not complete (審査未完了)', async () => {
    const service = makeService(
      { tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test' }) } },
      { getConnectAccount: jest.fn().mockResolvedValue({ charges_enabled: false, payouts_enabled: false }) },
    );
    await expect(
      service.createLink('tenant-a', { label: '参加費', amount: 1500 }),
    ).rejects.toThrow('審査が完了していません');
  });

  it('creates payment link scoped to the tenant\'s Connected Account (売上帰属確認)', async () => {
    const createdLink = { id: 'plink_123', url: 'https://buy.stripe.com/test', active: true };
    const { id: _stripeId, ...stripeRest } = createdLink;
    const dbLink = { id: 'db-link-1', stripePaymentLinkId: _stripeId, ...stripeRest };
    const createConnectPaymentLink = jest.fn().mockResolvedValue(createdLink);
    const prismaCreate = jest.fn().mockResolvedValue(dbLink);

    const service = makeService(
      {
        tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_connect_abc' }) },
        paymentLink: { create: prismaCreate },
      },
      {
        getConnectAccount: jest.fn().mockResolvedValue({ charges_enabled: true, payouts_enabled: true }),
        createConnectPaymentLink,
      },
    );

    const result = await service.createLink('tenant-a', { label: '参加費', amount: 1500 });

    expect(result).toBe(dbLink);
    // 決済リンクは Connected Account に紐付いて作成される
    expect(createConnectPaymentLink).toHaveBeenCalledWith(
      'acct_connect_abc',
      expect.objectContaining({ label: '参加費', amount: 1500, tenantId: 'tenant-a' }),
    );
    // DB に保存される内容に tenantId が含まれる
    expect(prismaCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-a',
          stripePaymentLinkId: 'plink_123',
        }),
      }),
    );
  });

  it('trims whitespace from label before saving', async () => {
    const createConnectPaymentLink = jest.fn().mockResolvedValue({ id: 'plink_123', url: 'https://buy.stripe.com/test' });
    const prismaCreate = jest.fn().mockResolvedValue({});

    const service = makeService(
      {
        tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test' }) },
        paymentLink: { create: prismaCreate },
      },
      {
        getConnectAccount: jest.fn().mockResolvedValue({ charges_enabled: true, payouts_enabled: true }),
        createConnectPaymentLink,
      },
    );

    await service.createLink('tenant-a', { label: '  参加費  ', amount: 1500 });

    expect(createConnectPaymentLink).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ label: '参加費' }),
    );
  });
});

describe('ComiuPayService.deactivateLink', () => {
  it('throws when link not found (prevents cross-tenant deactivation)', async () => {
    // findFirst に tenantId 条件が含まれているため、他テナントのリンクは見つからない
    const service = makeService({
      paymentLink: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    await expect(
      service.deactivateLink('tenant-b', 'link-belonging-to-tenant-a'),
    ).rejects.toThrow('リンクが見つかりません');
  });

  it('deactivates the link and updates DB to active=false', async () => {
    const link = { id: 'link-1', tenantId: 'tenant-a', stripePaymentLinkId: 'plink_abc' };
    const updatedLink = { ...link, active: false };
    const deactivateConnectPaymentLink = jest.fn().mockResolvedValue({});
    const prismaUpdate = jest.fn().mockResolvedValue(updatedLink);

    const service = makeService(
      {
        paymentLink: {
          findFirst: jest.fn().mockResolvedValue(link),
          update: prismaUpdate,
        },
        tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test' }) },
      },
      { deactivateConnectPaymentLink },
    );

    const result = await service.deactivateLink('tenant-a', 'link-1');

    expect(deactivateConnectPaymentLink).toHaveBeenCalledWith('acct_test', 'plink_abc');
    expect(prismaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { active: false } }),
    );
    expect(result).toBe(updatedLink);
  });

  it('verifies ownership by querying with both id and tenantId', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const service = makeService({ paymentLink: { findFirst } });

    await expect(
      service.deactivateLink('tenant-a', 'link-999'),
    ).rejects.toThrow(BadRequestException);

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'link-999', tenantId: 'tenant-a' },
    });
  });
});

describe('ComiuPayService.listPayments', () => {
  it('returns empty result when tenant has no stripeAccountId', async () => {
    const service = makeService({
      tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: null }) },
    });
    const result = await service.listPayments('tenant-a');
    expect(result).toEqual({ payments: [], total: 0 });
  });

  it('returns empty result when tenant has no payment links', async () => {
    const service = makeService(
      {
        tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test' }) },
        paymentLink: { findMany: jest.fn().mockResolvedValue([]) },
      },
      { listConnectCharges: jest.fn() },
    );
    const result = await service.listPayments('tenant-a');
    expect(result).toEqual({ payments: [], total: 0 });
  });

  it('filters charges to only those belonging to this tenant\'s payment links', async () => {
    const myLinkId = 'plink_mine';
    const otherLinkId = 'plink_other';

    const service = makeService(
      {
        tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test' }) },
        paymentLink: {
          findMany: jest.fn().mockResolvedValue([
            { stripePaymentLinkId: myLinkId, label: '参加費' },
          ]),
        },
      },
      {
        listConnectCharges: jest.fn().mockResolvedValue({
          data: [
            { id: 'ch_1', amount: 1500, paid: true, refunded: false, payment_link: myLinkId, status: 'succeeded', receipt_url: null, created: 1700000000 },
            { id: 'ch_2', amount: 2000, paid: true, refunded: false, payment_link: otherLinkId, status: 'succeeded', receipt_url: null, created: 1700000001 },
            { id: 'ch_3', amount: 1500, paid: false, refunded: false, payment_link: myLinkId, status: 'pending', receipt_url: null, created: 1700000002 },
          ],
        }),
      },
    );

    const result = await service.listPayments('tenant-a');

    // ch_1 のみが対象 (mine + paid=true + refunded=false)
    expect(result.payments).toHaveLength(1);
    expect(result.payments[0].id).toBe('ch_1');
    expect(result.total).toBe(1500);
  });

  it('calculates total revenue correctly across multiple payments', async () => {
    const linkId = 'plink_123';
    const service = makeService(
      {
        tenant: { findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test' }) },
        paymentLink: {
          findMany: jest.fn().mockResolvedValue([
            { stripePaymentLinkId: linkId, label: '参加費' },
          ]),
        },
      },
      {
        listConnectCharges: jest.fn().mockResolvedValue({
          data: [
            { id: 'ch_1', amount: 1500, paid: true, refunded: false, payment_link: linkId, status: 'succeeded', receipt_url: null, created: 1700000000 },
            { id: 'ch_2', amount: 2000, paid: true, refunded: false, payment_link: linkId, status: 'succeeded', receipt_url: null, created: 1700000001 },
            { id: 'ch_3', amount: 1000, paid: true, refunded: true, payment_link: linkId, status: 'succeeded', receipt_url: null, created: 1700000002 },
          ],
        }),
      },
    );

    const result = await service.listPayments('tenant-a');

    // ch_3 は refunded=true なので除外 → 1500 + 2000 = 3500
    expect(result.total).toBe(3500);
    expect(result.payments).toHaveLength(2);
  });
});
