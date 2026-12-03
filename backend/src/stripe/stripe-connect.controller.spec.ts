import { BadRequestException, ConflictException, InternalServerErrorException } from '@nestjs/common';
import { StripeConnectController } from './stripe-connect.controller';

function makeAccount(overrides: Record<string, unknown> = {}) {
  return {
    id: 'acct_test_123',
    charges_enabled: true,
    payouts_enabled: true,
    details_submitted: true,
    requirements: { currently_due: [], past_due: [] },
    metadata: { tenantId: 'tenant-a' },
    settings: { dashboard: { display_name: 'テスト団体' } },
    business_profile: { name: null },
    ...overrides,
  };
}

function makePrisma(opts: {
  tenant?: object | null;
  conflict?: object | null;
}) {
  return {
    tenant: {
      findUnique: jest.fn().mockResolvedValue(
        opts.tenant !== undefined
          ? opts.tenant
          : { id: 'tenant-a', stripeAccountId: null, paymentMode: 'direct' },
      ),
      findFirst: jest.fn().mockResolvedValue(opts.conflict ?? null),
      update: jest.fn().mockResolvedValue({}),
    },
  };
}

function makeStripe(accountOverrides?: Record<string, unknown>, shouldThrow = false) {
  const retrieveMock = shouldThrow
    ? jest.fn().mockRejectedValue(new Error('Stripe API error'))
    : jest.fn().mockResolvedValue(makeAccount(accountOverrides ?? {}));

  return {
    createConnectAccount: jest.fn().mockResolvedValue({ id: 'acct_new_456' }),
    createOnboardingLink: jest.fn().mockResolvedValue({ url: 'https://connect.stripe.com/onboard/test' }),
    getPlatformClient: jest.fn().mockReturnValue({ accounts: { retrieve: retrieveMock } }),
  };
}

// ─── onboard ───────────────────────────────────────────────────────────────

describe('StripeConnectController.startOnboarding', () => {
  it('新規テナント: Expressアカウントを作成してオンボーディングURLを返す', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: null, paymentMode: 'direct' } });
    const stripe = makeStripe();
    const ctrl = new StripeConnectController(stripe as never, prisma as never);

    const result = await ctrl.startOnboarding('tenant-a', { user: { email: 'admin@example.com' } } as never);

    expect(stripe.createConnectAccount).toHaveBeenCalledWith('admin@example.com', 'tenant-a');
    expect(prisma.tenant.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ stripeAccountId: 'acct_new_456' }) }),
    );
    expect(result.url).toBe('https://connect.stripe.com/onboard/test');
  });

  it('既にstripeAccountIdがある: 新規作成せず再オンボーディングURLを返す', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: 'acct_existing', paymentMode: 'direct' } });
    const stripe = makeStripe();
    const ctrl = new StripeConnectController(stripe as never, prisma as never);

    await ctrl.startOnboarding('tenant-a', { user: {} } as never);

    expect(stripe.createConnectAccount).not.toHaveBeenCalled();
    expect(prisma.tenant.update).not.toHaveBeenCalled();
  });

  it('連携開始時にpaymentModeを変更しない', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: null, paymentMode: 'direct' } });
    const stripe = makeStripe();
    const ctrl = new StripeConnectController(stripe as never, prisma as never);

    await ctrl.startOnboarding('tenant-a', { user: {} } as never);

    const updateCall = prisma.tenant.update.mock.calls[0][0];
    expect(updateCall.data).not.toHaveProperty('paymentMode');
  });

  it('別団体が同じaccountIdを持つ場合はConflictExceptionを投げる', async () => {
    const prisma = makePrisma({
      tenant: { id: 'tenant-a', stripeAccountId: null, paymentMode: 'direct' },
      conflict: { id: 'tenant-b' },
    });
    const stripe = makeStripe();
    const ctrl = new StripeConnectController(stripe as never, prisma as never);

    await expect(
      ctrl.startOnboarding('tenant-a', { user: {} } as never),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('テナントが見つからない場合はBadRequestExceptionを投げる', async () => {
    const prisma = makePrisma({ tenant: null });
    const ctrl = new StripeConnectController(makeStripe() as never, prisma as never);

    await expect(
      ctrl.startOnboarding('tenant-x', { user: {} } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

// ─── status ────────────────────────────────────────────────────────────────

describe('StripeConnectController.getStatus', () => {
  it('stripeAccountIdがない場合はconnected: falseを返す', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: null, paymentMode: 'direct' } });
    const ctrl = new StripeConnectController(makeStripe() as never, prisma as never);

    const result = await ctrl.getStatus('tenant-a');
    expect(result.connected).toBe(false);
  });

  it('連携済みテナントの詳細ステータスを返す', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: 'acct_test_123', paymentMode: 'connect' } });
    const ctrl = new StripeConnectController(makeStripe() as never, prisma as never);

    const result = await ctrl.getStatus('tenant-a');
    expect(result).toMatchObject({
      connected: true,
      chargesEnabled: true,
      payoutsEnabled: true,
      detailsSubmitted: true,
      requirementsDue: [],
      displayName: 'テスト団体',
    });
  });

  it('Stripe APIエラー時は未連携と誤認させずInternalServerErrorExceptionを投げる', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: 'acct_test_123', paymentMode: 'connect' } });
    const ctrl = new StripeConnectController(makeStripe({}, true) as never, prisma as never);

    await expect(ctrl.getStatus('tenant-a')).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('metadataのtenantIdが別テナントのものならBadRequestExceptionを投げる', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-b', stripeAccountId: 'acct_test_123', paymentMode: 'connect' } });
    const ctrl = new StripeConnectController(
      makeStripe({ metadata: { tenantId: 'tenant-a' } }) as never,
      prisma as never,
    );

    await expect(ctrl.getStatus('tenant-b')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('metadataがない場合はDBの紐付けを信頼して正常に返す', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: 'acct_test_123', paymentMode: 'direct' } });
    const ctrl = new StripeConnectController(
      makeStripe({ metadata: {} }) as never,
      prisma as never,
    );

    const result = await ctrl.getStatus('tenant-a');
    expect(result.connected).toBe(true);
  });

  it('requirementsDueにcurrently_dueとpast_dueをまとめて返す', async () => {
    const prisma = makePrisma({ tenant: { id: 'tenant-a', stripeAccountId: 'acct_test_123', paymentMode: 'connect' } });
    const ctrl = new StripeConnectController(
      makeStripe({
        requirements: { currently_due: ['individual.id_number'], past_due: ['company.tax_id'] },
      }) as never,
      prisma as never,
    );

    const result = await ctrl.getStatus('tenant-a');
    expect(result.requirementsDue).toEqual(['individual.id_number', 'company.tax_id']);
  });
});
