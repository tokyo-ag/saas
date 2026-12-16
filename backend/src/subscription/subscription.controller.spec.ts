import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { SubscriptionController } from './subscription.controller';
import { AdminGuard } from '../auth/admin.guard';

function makeCtrl(prisma: Record<string, unknown>, stripe: Record<string, unknown> = {}) {
  return new SubscriptionController(stripe as never, prisma as never);
}

const basePlan = {
  id: 'plan-1',
  tenantId: 'tenant-a',
  name: 'スタンダード',
  description: null,
  monthlyPrice: 1000,
  features: [],
  memberEventPriceMale: null,
  memberEventPriceFemale: null,
  active: true,
  stripeProductId: 'prod_test',
  stripePriceId: 'price_test',
  deletedAt: null,
  createdAt: new Date('2026-01-01'),
};

// ─── listPlans ──────────────────────────────────────────────────────────────

describe('SubscriptionController.listPlans', () => {
  it('会員数付きのプラン一覧を返す', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { ...basePlan, _count: { subscriptions: 5 } },
    ]);
    const ctrl = makeCtrl({
      tenant: { findUnique: jest.fn().mockResolvedValue({ plan: 'pro' }) },
      subscriptionPlan: { findMany },
    });

    const result = await ctrl.listPlans('tenant-a');

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant-a', deletedAt: null },
        include: { _count: { select: { subscriptions: { where: { status: 'active' } } } } },
      }),
    );
    expect(result[0].activeSubscriberCount).toBe(5);
    expect(result[0].name).toBe('スタンダード');
  });
});

// ─── createPlan ─────────────────────────────────────────────────────────────

describe('SubscriptionController.createPlan', () => {
  it('プラン名が空の場合はBadRequestException', async () => {
    const ctrl = makeCtrl({});
    await expect(
      ctrl.createPlan('tenant-a', { name: '  ', monthlyPrice: 1000 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('月額料金が100円未満はBadRequestException', async () => {
    const ctrl = makeCtrl({});
    await expect(
      ctrl.createPlan('tenant-a', { name: 'プラン', monthlyPrice: 50 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('paymentMode !== connect の場合はBadRequestException', async () => {
    const ctrl = makeCtrl({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'direct' }),
      },
    });
    await expect(
      ctrl.createPlan('tenant-a', { name: 'プラン', monthlyPrice: 1000 }),
    ).rejects.toThrow('Connect決済が有効になっていません');
  });

  it('stripeAccountId がない場合はBadRequestException', async () => {
    const ctrl = makeCtrl({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ stripeAccountId: null, paymentMode: 'connect' }),
      },
    });
    await expect(
      ctrl.createPlan('tenant-a', { name: 'プラン', monthlyPrice: 1000 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('Stripe Product と Price を作成してDBに保存する', async () => {
    const createSubscriptionProduct = jest.fn().mockResolvedValue({ id: 'prod_new' });
    const createSubscriptionPrice = jest.fn().mockResolvedValue({ id: 'price_new' });
    const prismaCreate = jest.fn().mockResolvedValue({ ...basePlan, id: 'plan-new' });

    const ctrl = makeCtrl(
      {
        tenant: {
          findUnique: jest.fn().mockResolvedValue({ stripeAccountId: 'acct_test', paymentMode: 'connect' }),
        },
        subscriptionPlan: { create: prismaCreate },
      },
      { createSubscriptionProduct, createSubscriptionPrice },
    );

    const result = await ctrl.createPlan('tenant-a', { name: ' プレミアム ', monthlyPrice: 2000 });

    expect(createSubscriptionProduct).toHaveBeenCalledWith('acct_test', expect.objectContaining({ name: 'プレミアム' }));
    expect(createSubscriptionPrice).toHaveBeenCalledWith('acct_test', expect.objectContaining({ monthlyPrice: 2000 }));
    expect(prismaCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-a',
          name: 'プレミアム',
          monthlyPrice: 2000,
          stripeProductId: 'prod_new',
          stripePriceId: 'price_new',
        }),
      }),
    );
    expect(result.id).toBe('plan-new');
  });
});

// ─── updatePlan ─────────────────────────────────────────────────────────────

describe('SubscriptionController.updatePlan', () => {
  it('存在しないプランはNotFoundException', async () => {
    const ctrl = makeCtrl({
      subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    await expect(
      ctrl.updatePlan('tenant-a', 'plan-999', { name: '新名前' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('メタデータのみ更新（Priceは変更しない）', async () => {
    const updated = { ...basePlan, name: '新プラン', features: ['特典A'] };
    const findFirst = jest.fn().mockResolvedValue(basePlan);
    const update = jest.fn().mockResolvedValue(updated);

    const ctrl = makeCtrl({ subscriptionPlan: { findFirst, update } });

    const result = await ctrl.updatePlan('tenant-a', 'plan-1', {
      name: '新プラン',
      features: ['特典A'],
    });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'plan-1' },
        data: expect.objectContaining({ name: '新プラン', features: ['特典A'] }),
      }),
    );
    expect(result.name).toBe('新プラン');
  });

  it('activeフラグを更新できる', async () => {
    const findFirst = jest.fn().mockResolvedValue(basePlan);
    const update = jest.fn().mockResolvedValue({ ...basePlan, active: false });

    const ctrl = makeCtrl({ subscriptionPlan: { findFirst, update } });

    await ctrl.updatePlan('tenant-a', 'plan-1', { active: false });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ active: false }),
      }),
    );
  });
});

// ─── deletePlan ─────────────────────────────────────────────────────────────

describe('SubscriptionController.deletePlan', () => {
  it('存在しないプランはNotFoundException', async () => {
    const ctrl = makeCtrl({
      subscriptionPlan: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    await expect(ctrl.deletePlan('tenant-a', 'plan-999')).rejects.toThrow(NotFoundException);
  });

  it('有効な会員がいる場合は削除ブロック', async () => {
    const ctrl = makeCtrl({
      subscriptionPlan: {
        findFirst: jest.fn().mockResolvedValue({
          ...basePlan,
          _count: { subscriptions: 3 },
        }),
      },
    });
    await expect(ctrl.deletePlan('tenant-a', 'plan-1')).rejects.toThrow(BadRequestException);
  });

  it('有効な会員0人ならソフトデリート実行', async () => {
    const prismaUpdate = jest.fn().mockResolvedValue({});
    const ctrl = makeCtrl({
      subscriptionPlan: {
        findFirst: jest.fn().mockResolvedValue({ ...basePlan, _count: { subscriptions: 0 } }),
        update: prismaUpdate,
      },
    });

    await ctrl.deletePlan('tenant-a', 'plan-1');

    expect(prismaUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'plan-1' },
        data: expect.objectContaining({ active: false }),
      }),
    );
    expect(prismaUpdate.mock.calls[0][0].data.deletedAt).toBeInstanceOf(Date);
  });
});

// ─── AdminGuard JWT認証テスト ────────────────────────────────────────────────

describe('AdminGuard — SubscriptionModule JWT認証', () => {
  const TEST_SECRET = 'test-secret-for-subscription-auth';

  function makeGuard(secret: string) {
    return new AdminGuard(new JwtService({ secret }));
  }

  function makeContext(authHeader?: string) {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          headers: authHeader ? { authorization: authHeader } : {},
          user: undefined as unknown,
        }),
      }),
    } as unknown as import('@nestjs/common').ExecutionContext;
  }

  function signToken(payload: object, secret = TEST_SECRET) {
    return new JwtService({ secret }).sign(payload);
  }

  it('有効なJWTで認証成功しtrueを返す', () => {
    const guard = makeGuard(TEST_SECRET);
    const token = signToken({ sub: 'admin-1', tenantId: 'tenant-a' });
    expect(guard.canActivate(makeContext(`Bearer ${token}`))).toBe(true);
  });

  it('無効なJWT（別シークレット）で401 UnauthorizedException', () => {
    const guard = makeGuard(TEST_SECRET);
    const token = signToken({ sub: 'admin-1', tenantId: 'tenant-a' }, 'wrong-secret');
    expect(() => guard.canActivate(makeContext(`Bearer ${token}`))).toThrow(UnauthorizedException);
  });

  it('Authorizationヘッダーなしで401 UnauthorizedException', () => {
    const guard = makeGuard(TEST_SECRET);
    expect(() => guard.canActivate(makeContext())).toThrow(UnauthorizedException);
  });

  it('mobile-manage スコープのトークンで401 UnauthorizedException（テナント分離）', () => {
    const guard = makeGuard(TEST_SECRET);
    const token = signToken({ sub: 'mobile-1', tenantId: 'tenant-a', scope: 'mobile-manage' });
    expect(() => guard.canActivate(makeContext(`Bearer ${token}`))).toThrow(UnauthorizedException);
  });

  it('異なるtenantIdのトークンでもJWT検証自体は通過（テナント制御はコントローラー層）', () => {
    const guard = makeGuard(TEST_SECRET);
    const token = signToken({ sub: 'admin-2', tenantId: 'tenant-b' });
    // GuardはtenantId一致チェックをしない。コントローラーがreq.user.tenantIdで制御する。
    expect(guard.canActivate(makeContext(`Bearer ${token}`))).toBe(true);
  });
});

// ─── listSubscribers ────────────────────────────────────────────────────────

describe('SubscriptionController.listSubscribers', () => {
  it('会員とプラン情報を含むサブスク一覧を返す', async () => {
    const subs = [
      {
        id: 'sub-1',
        memberId: 'member-1',
        planId: 'plan-1',
        status: 'active',
        currentPeriodEnd: null,
        cancelledAt: null,
        createdAt: new Date('2026-01-01'),
        member: { lineDisplayName: 'テスト太郎', name: null, gender: 'male' },
        plan: { name: 'スタンダード', monthlyPrice: 1000 },
      },
    ];
    const findMany = jest.fn().mockResolvedValue(subs);
    const ctrl = makeCtrl({ memberSubscription: { findMany } });

    const result = await ctrl.listSubscribers('tenant-a');

    expect(result).toHaveLength(1);
    expect(result[0].memberName).toBe('テスト太郎');
    expect(result[0].planName).toBe('スタンダード');
    expect(result[0].status).toBe('active');
  });

  it('name がある場合は lineDisplayName より name を優先する', async () => {
    const subs = [
      {
        id: 'sub-2',
        memberId: 'member-2',
        planId: 'plan-1',
        status: 'active',
        currentPeriodEnd: null,
        cancelledAt: null,
        createdAt: new Date('2026-01-01'),
        member: { lineDisplayName: 'LINE名', name: '本名', gender: 'female' },
        plan: { name: 'スタンダード', monthlyPrice: 1000 },
      },
    ];
    const ctrl = makeCtrl({ memberSubscription: { findMany: jest.fn().mockResolvedValue(subs) } });

    const result = await ctrl.listSubscribers('tenant-a');

    expect(result[0].memberName).toBe('本名');
  });
});
