import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SubscriptionLiffController } from './subscription-liff.controller';

const mockAppFee = {
  getEffectiveFeeConfig: jest.fn().mockResolvedValue({ feeRate: 0.007, enabled: false, configId: '' }),
};

function makeCtrl(prisma: Record<string, unknown>, stripe: Record<string, unknown> = {}, appFee = mockAppFee) {
  // E-03: inject $transaction and $executeRaw so unit tests work without a real DB connection
  const withTx = {
    ...prisma,
    $executeRaw: jest.fn().mockResolvedValue(0),
    $transaction: jest.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = { ...prisma, $executeRaw: jest.fn().mockResolvedValue(0) };
      return fn(tx);
    }),
  };
  return new SubscriptionLiffController(stripe as never, withTx as never, appFee as never);
}

const baseMember = { id: 'member-1', lineDisplayName: 'テスト太郎' };
const basePlan = {
  id: 'plan-1',
  tenantId: 'tenant-a',
  name: 'スタンダード',
  description: null,
  monthlyPrice: 1000,
  features: [],
  memberEventPriceMale: 1500,
  memberEventPriceFemale: 500,
  active: true,
  stripeProductId: 'prod_test',
  stripePriceId: 'price_test',
  deletedAt: null,
  createdAt: new Date('2026-01-01'),
};

// ─── getSubscriptions ───────────────────────────────────────────────────────

describe('SubscriptionLiffController.getSubscriptions', () => {
  it('プラン一覧とサブスク状態と会員料金を返す', async () => {
    const memberFindUnique = jest.fn().mockResolvedValue(baseMember);
    const planFindMany = jest.fn().mockResolvedValue([basePlan]);
    const subFindMany = jest.fn().mockResolvedValue([
      {
        id: 'sub-1',
        planId: 'plan-1',
        status: 'active',
        currentPeriodEnd: null,
        cancelledAt: null,
        plan: { name: 'スタンダード' },
      },
    ]);

    const ctrl = makeCtrl({
      member: { findUnique: memberFindUnique },
      subscriptionPlan: { findMany: planFindMany },
      memberSubscription: { findMany: subFindMany },
    });

    const result = await ctrl.getSubscriptions('tenant-a', 'U_line_123');

    expect(result.plans).toHaveLength(1);
    expect(result.mySubscriptions[0].planName).toBe('スタンダード');
    expect(result.activeSubscribedPlanIds).toContain('plan-1');
    expect(result.memberPricing.priceMale).toBe(1500);
    expect(result.memberPricing.priceFemale).toBe(500);
  });

  it('会員料金は複数の有効なプランの最小値を返す（best pricing）', async () => {
    const plan2 = { ...basePlan, id: 'plan-2', memberEventPriceMale: 1000, memberEventPriceFemale: 300 };

    const ctrl = makeCtrl({
      member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
      subscriptionPlan: { findMany: jest.fn().mockResolvedValue([basePlan, plan2]) },
      memberSubscription: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'sub-1', planId: 'plan-1', status: 'active', currentPeriodEnd: null, cancelledAt: null, plan: { name: 'スタンダード' } },
          { id: 'sub-2', planId: 'plan-2', status: 'active', currentPeriodEnd: null, cancelledAt: null, plan: { name: 'プレミアム' } },
        ]),
      },
    });

    const result = await ctrl.getSubscriptions('tenant-a', 'U_line_123');

    // 男性: min(1500, 1000) = 1000; 女性: min(500, 300) = 300
    expect(result.memberPricing.priceMale).toBe(1000);
    expect(result.memberPricing.priceFemale).toBe(300);
  });

  it('メンバーが存在しない場合はBadRequestException', async () => {
    const ctrl = makeCtrl({
      member: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    await expect(ctrl.getSubscriptions('tenant-a', 'U_unknown')).rejects.toThrow(BadRequestException);
  });
});

// ─── startCheckout ──────────────────────────────────────────────────────────

describe('SubscriptionLiffController.startCheckout', () => {
  it('Connect未有効の場合はBadRequestException', async () => {
    const ctrl = makeCtrl({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ stripeAccountId: null, paymentMode: 'direct' }),
      },
      subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(basePlan) },
      member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
      memberSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    await expect(ctrl.startCheckout('tenant-a', 'plan-1', 'U_line_123')).rejects.toThrow(BadRequestException);
  });

  it('プランが存在しない場合はNotFoundException', async () => {
    const ctrl = makeCtrl({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
      },
      subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(null) },
      member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
      memberSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    await expect(ctrl.startCheckout('tenant-a', 'plan-999', 'U_line_123')).rejects.toThrow(NotFoundException);
  });

  it('② active/past_due/incomplete のサブスクがある場合は二重加入ブロック', async () => {
    const ctrl = makeCtrl({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
      },
      subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(basePlan) },
      member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
      memberSubscription: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sub-existing', status: 'active' }),
      },
    });
    await expect(ctrl.startCheckout('tenant-a', 'plan-1', 'U_line_123')).rejects.toThrow('既にこのプランに加入しています');
  });

  it('② past_dueでも二重加入ブロック', async () => {
    const ctrl = makeCtrl({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
      },
      subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(basePlan) },
      member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
      memberSubscription: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sub-past-due', status: 'past_due' }),
      },
    });
    await expect(ctrl.startCheckout('tenant-a', 'plan-1', 'U_line_123')).rejects.toThrow(BadRequestException);
  });

  it('新規加入: CheckoutセッションURLを返す', async () => {
    const createSubscriptionCheckoutSession = jest.fn().mockResolvedValue({
      url: 'https://checkout.stripe.com/pay/test_session',
    });

    const ctrl = makeCtrl(
      {
        tenant: {
          findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
        },
        subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(basePlan) },
        member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
        memberSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
      },
      { createSubscriptionCheckoutSession },
    );

    const result = await ctrl.startCheckout('tenant-a', 'plan-1', 'U_line_123');

    expect(result.url).toBe('https://checkout.stripe.com/pay/test_session');
    expect(createSubscriptionCheckoutSession).toHaveBeenCalledWith(
      'acct_test',
      expect.objectContaining({
        priceId: 'price_test',
        memberId: 'member-1',
        planId: 'plan-1',
        tenantId: 'tenant-a',
      }),
    );
  });

  it('Application Fee有効時: applicationFeePercent=0.007がStripeに渡される（サブスク0.7%）', async () => {
    const createSubscriptionCheckoutSession = jest.fn().mockResolvedValue({
      url: 'https://checkout.stripe.com/pay/fee_session',
    });
    const appFeeOn = {
      getEffectiveFeeConfig: jest.fn().mockResolvedValue({ feeRate: 0.007, enabled: true, configId: 'cfg-g' }),
    };

    const ctrl = makeCtrl(
      {
        tenant: {
          findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
        },
        subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(basePlan) },
        member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
        memberSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
      },
      { createSubscriptionCheckoutSession },
      appFeeOn,
    );

    await ctrl.startCheckout('tenant-a', 'plan-1', 'U_line_123');

    // applicationFeePercent=0.007 → stripe.service.ts が *100 して 0.7% をStripeへ渡す
    expect(createSubscriptionCheckoutSession).toHaveBeenCalledWith(
      'acct_test',
      expect.objectContaining({ applicationFeePercent: 0.007 }),
    );
  });

  it('Application Fee無効時: applicationFeePercentはundefined（徴収しない）', async () => {
    const createSubscriptionCheckoutSession = jest.fn().mockResolvedValue({
      url: 'https://checkout.stripe.com/pay/no_fee_session',
    });

    const ctrl = makeCtrl(
      {
        tenant: {
          findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
        },
        subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(basePlan) },
        member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
        memberSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
      },
      { createSubscriptionCheckoutSession },
      // mockAppFee default: enabled=false
    );

    await ctrl.startCheckout('tenant-a', 'plan-1', 'U_line_123');

    expect(createSubscriptionCheckoutSession).toHaveBeenCalledWith(
      'acct_test',
      expect.objectContaining({ applicationFeePercent: undefined }),
    );
  });

  it('別団体への誤紐付け防止: 別テナントのプランIDでは加入できない', async () => {
    const ctrl = makeCtrl({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
      },
      // tenantId条件でfindFirstするため別テナントのプランはnullになる
      subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(null) },
      member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
      memberSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
    });

    await expect(ctrl.startCheckout('tenant-a', 'plan-of-other-tenant', 'U_line_123')).rejects.toThrow(NotFoundException);
  });
});

// ─── cancelSubscription ─────────────────────────────────────────────────────

describe('SubscriptionLiffController.cancelSubscription', () => {
  it('有効なサブスクがない場合はNotFoundException', async () => {
    const ctrl = makeCtrl({
      member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
      memberSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    await expect(ctrl.cancelSubscription('tenant-a', 'plan-1', 'U_line_123')).rejects.toThrow(NotFoundException);
  });

  it('Stripeサブスクをキャンセルしてstatus=cancelledに更新する', async () => {
    const cancelSubscription = jest.fn().mockResolvedValue({});
    const prismaUpdate = jest.fn().mockResolvedValue({});

    const ctrl = makeCtrl(
      {
        member: { findUnique: jest.fn().mockResolvedValue(baseMember) },
        memberSubscription: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'sub-1',
            stripeSubscriptionId: 'sub_stripe_123',
            status: 'active',
          }),
          update: prismaUpdate,
        },
        tenant: {
          findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test' }),
        },
      },
      { cancelSubscription },
    );

    const result = await ctrl.cancelSubscription('tenant-a', 'plan-1', 'U_line_123');

    expect(cancelSubscription).toHaveBeenCalledWith('acct_test', 'sub_stripe_123');
    expect(prismaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sub-1' },
        data: expect.objectContaining({ status: 'cancelled' }),
      }),
    );
    expect(result).toEqual({ success: true });
  });
});
