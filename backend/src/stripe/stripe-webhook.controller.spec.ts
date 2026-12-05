import { Plan, ReservationStatus } from '@prisma/client';
import { StripeWebhookController } from './stripe-webhook.controller';

const mockConstructEvent = jest.fn();
jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    webhooks: { constructEvent: mockConstructEvent },
    subscriptions: { cancel: jest.fn() },
  })),
}));

const mockLineMessaging = { sendPaymentComplete: jest.fn().mockResolvedValue(undefined) };

const mockStripeService = {
  constructEvent: mockConstructEvent,
  getPaymentIntentWithFees: jest.fn().mockResolvedValue({ stripeFeeAmount: null, balanceTxnId: null, applicationFeeId: null }),
};

function makeCtrl(prisma: Record<string, unknown>) {
  return new StripeWebhookController(mockStripeService as never, prisma as never, mockLineMessaging as never);
}

function withEvent(event: Record<string, unknown>) {
  mockConstructEvent.mockReturnValue(event);
  return { rawBody: Buffer.from('{}') };
}

describe('StripeWebhookController billing webhook', () => {
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...env,
      STRIPE_BILLING_WEBHOOK_SECRET: 'whsec_test',
      STRIPE_BILLING_SECRET_KEY: 'sk_test_billing',
      STRIPE_PRO_PRICE_ID: 'price_pro_123',
      STRIPE_STANDARD_PRICE_ID: 'price_standard_456',
    };
  });

  afterEach(() => {
    process.env = env;
  });

  describe('customer.subscription.deleted', () => {
    it('downgrades when subscription ID matches stored subscription', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_active', customer: 'cus_123' } },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(updateMany).toHaveBeenCalledWith({
        where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_active' },
        data: { plan: Plan.free, stripeSubscriptionId: null },
      });
    });

    it('does NOT affect current subscription when old subscription is deleted (out-of-order)', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 0 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_old', customer: 'cus_123' } },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      // where includes sub_old so the row with sub_new is never touched
      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_old' },
        }),
      );
    });
  });

  describe('invoice.payment_failed', () => {
    it('does NOT downgrade on payment failure (Stripe handles retries)', async () => {
      const updateMany = jest.fn();
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'invoice.payment_failed',
        data: { object: { customer: 'cus_123' } },
      });

      const result = await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(result).toEqual({ received: true });
      expect(updateMany).not.toHaveBeenCalled();
    });
  });

  describe('invoice.payment_succeeded', () => {
    it('restores pro plan from Price ID when payment recovers', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'invoice.payment_succeeded',
        data: {
          object: {
            customer: 'cus_123',
            subscription: 'sub_active',
            lines: { data: [{ price: { id: 'price_pro_123' } }] },
          },
        },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(updateMany).toHaveBeenCalledWith({
        where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_active' },
        data: expect.objectContaining({ plan: Plan.pro, planStartedAt: expect.any(Date) }),
      });
    });

    it('restores standard plan from Price ID', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'invoice.payment_succeeded',
        data: {
          object: {
            customer: 'cus_123',
            subscription: 'sub_active',
            lines: { data: [{ price: { id: 'price_standard_456' } }] },
          },
        },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(updateMany).toHaveBeenCalledWith({
        where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_active' },
        data: expect.objectContaining({ plan: Plan.standard }),
      });
    });

    it('duplicate events are idempotent (same where/data, DB handles repeated writes)', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const event = {
        type: 'invoice.payment_succeeded',
        data: {
          object: {
            customer: 'cus_123',
            subscription: 'sub_active',
            lines: { data: [{ price: { id: 'price_pro_123' } }] },
          },
        },
      };

      await ctrl.handleBillingWebhook(withEvent(event) as never, 'sig');
      await ctrl.handleBillingWebhook(withEvent(event) as never, 'sig');

      expect(updateMany).toHaveBeenCalledTimes(2);
      // Both calls use identical where clause — safe to process twice
      for (const call of updateMany.mock.calls) {
        expect(call[0].where).toEqual({
          stripeCustomerId: 'cus_123',
          stripeSubscriptionId: 'sub_active',
        });
        expect(call[0].data.plan).toBe(Plan.pro);
      }
    });

    it('ignores stale payment event for a replaced subscription (out-of-order)', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 0 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'invoice.payment_succeeded',
        data: {
          object: {
            customer: 'cus_123',
            subscription: 'sub_old', // current DB row has sub_new
            lines: { data: [{ price: { id: 'price_pro_123' } }] },
          },
        },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      // where restricts to sub_old — no row matches, current subscription unaffected
      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_old' },
        }),
      );
    });
  });

  describe('customer.subscription.updated', () => {
    it('downgrades on canceled status', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'customer.subscription.updated',
        data: {
          object: {
            id: 'sub_active',
            customer: 'cus_123',
            status: 'canceled',
            items: { data: [{ price: { id: 'price_pro_123' } }] },
          },
        },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(updateMany).toHaveBeenCalledWith({
        where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_active' },
        data: { plan: Plan.free, stripeSubscriptionId: null },
      });
    });

    it('updates plan from Price ID on active status', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'customer.subscription.updated',
        data: {
          object: {
            id: 'sub_active',
            customer: 'cus_123',
            status: 'active',
            items: { data: [{ price: { id: 'price_standard_456' } }] },
          },
        },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(updateMany).toHaveBeenCalledWith({
        where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_active' },
        data: { plan: Plan.standard },
      });
    });

    it('does NOT update plan for unrecognized Price ID', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 0 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        type: 'customer.subscription.updated',
        data: {
          object: {
            id: 'sub_active',
            customer: 'cus_123',
            status: 'active',
            items: { data: [{ price: { id: 'price_unknown_999' } }] },
          },
        },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(updateMany).not.toHaveBeenCalled();
    });
  });
});

describe('StripeWebhookController Connect webhook', () => {
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...env,
      STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect_test',
      STRIPE_BILLING_SECRET_KEY: 'sk_test_billing',
    };
  });

  afterEach(() => {
    process.env = env;
  });

  it('throws ServiceUnavailableException (503) when STRIPE_CONNECT_WEBHOOK_SECRET is not set', async () => {
    delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    const ctrl = makeCtrl({ tenant: { findFirst: jest.fn() } });
    await expect(
      ctrl.handleConnectWebhook({ rawBody: Buffer.from('{}') } as never, 'sig'),
    ).rejects.toThrow('Connect webhook not configured');
    expect(mockConstructEvent).not.toHaveBeenCalled();
  });

  it('throws BadRequestException on invalid signature', async () => {
    mockConstructEvent.mockImplementation(() => { throw new Error('invalid sig'); });
    const ctrl = makeCtrl({ tenant: { findFirst: jest.fn() } });
    await expect(
      ctrl.handleConnectWebhook({ rawBody: Buffer.from('{}') } as never, 'bad_sig'),
    ).rejects.toThrow('Connect webhook signature verification failed');
  });

  it('ignores event with no account field', async () => {
    const findFirst = jest.fn();
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({ type: 'checkout.session.completed', data: { object: {} } });
    // account フィールドなし
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('ignores checkout.session.completed when payment_status is not paid', async () => {
    const findFirst = jest.fn();
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_test', payment_status: 'unpaid', amount_total: 1000 } },
    });
    await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('logs payment success when tenant owns the Connect account', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' });
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_test', payment_status: 'paid', amount_total: 1500 } },
    });
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
    expect(findFirst).toHaveBeenCalledWith({
      where: { stripeAccountId: 'acct_connect_123' },
      select: { id: true, name: true },
    });
  });

  it('ignores checkout.session.completed for unknown accountId', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_unknown',
      data: { object: { id: 'cs_test', payment_status: 'paid', amount_total: 1500 } },
    });
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
  });

  it('skips async_payment_succeeded when payment_status is not paid', async () => {
    const findFirst = jest.fn();
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({
      type: 'checkout.session.async_payment_succeeded',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_async', payment_status: 'no_payment_required', amount_total: 2000 } },
    });
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('logs async_payment_succeeded and verifies tenant ownership when payment_status is paid', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' });
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({
      type: 'checkout.session.async_payment_succeeded',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_async', payment_status: 'paid', amount_total: 2000 } },
    });
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
    expect(findFirst).toHaveBeenCalledWith({
      where: { stripeAccountId: 'acct_connect_123' },
      select: { id: true, name: true },
    });
  });

  it('logs async_payment_failed with warn', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'tenant-1' });
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({
      type: 'checkout.session.async_payment_failed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_failed' } },
    });
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
  });
});

describe('StripeWebhookController Connect webhook - event reservation handling', () => {
  const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...env,
      STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect_test',
      STRIPE_BILLING_SECRET_KEY: 'sk_test_billing',
    };
  });

  afterEach(() => {
    process.env = env;
  });

  function makeConnectCtrl(tenantResult: unknown, updateManyFn = jest.fn().mockResolvedValue({ count: 1 })) {
    return makeCtrl({
      tenant: { findFirst: jest.fn().mockResolvedValue(tenantResult) },
      reservation: { updateMany: updateManyFn },
    });
  }

  it('confirms event reservation on checkout.session.completed with valid reservationId', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const ctrl = makeConnectCtrl({ id: 'tenant-1', name: 'Club A' }, updateMany);
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_connect',
          payment_status: 'paid',
          amount_total: 2000,
          payment_intent: 'pi_connect_123',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    const result = await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: VALID_UUID,
        tenantId: 'tenant-1',
        status: ReservationStatus.waiting_payment,
      },
      data: {
        status: ReservationStatus.reserved,
        paidAt: expect.any(Date),
        paymentStatus: 'paid',
        stripePaymentIntentId: 'pi_connect_123',
      },
    });
  });

  it('skips reservation update on checkout.session.completed without reservationId (COMIUペイ)', async () => {
    const updateMany = jest.fn();
    const ctrl = makeConnectCtrl({ id: 'tenant-1', name: 'Club A' }, updateMany);
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_payment_link',
          payment_status: 'paid',
          amount_total: 1500,
          metadata: { tenantId: 'tenant-1' }, // reservationId なし = COMIUペイ
        },
      },
    });

    const result = await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('confirms event reservation on async_payment_succeeded', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const ctrl = makeConnectCtrl({ id: 'tenant-1', name: 'Club B' }, updateMany);
    const req = withEvent({
      type: 'checkout.session.async_payment_succeeded',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_async',
          payment_status: 'paid',
          amount_total: 3000,
          payment_intent: 'pi_async_456',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: VALID_UUID,
        tenantId: 'tenant-1',
        status: ReservationStatus.waiting_payment,
      },
      data: expect.objectContaining({ status: ReservationStatus.reserved }),
    });
  });

  it('cancels event reservation on async_payment_failed with reservationId', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const ctrl = makeConnectCtrl({ id: 'tenant-1' }, updateMany);
    const req = withEvent({
      type: 'checkout.session.async_payment_failed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_failed',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: VALID_UUID,
        tenantId: 'tenant-1',
        status: ReservationStatus.waiting_payment,
      },
      data: { status: ReservationStatus.cancelled, paymentStatus: 'failed' },
    });
  });

  it('releases reservation slot on checkout.session.expired with reservationId', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const ctrl = makeConnectCtrl({ id: 'tenant-1' }, updateMany);
    const req = withEvent({
      type: 'checkout.session.expired',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_expired',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: VALID_UUID,
        tenantId: 'tenant-1',
        status: ReservationStatus.waiting_payment,
      },
      data: { status: ReservationStatus.cancelled, paymentStatus: 'expired' },
    });
  });

  it('skips reservation update on session.expired without reservationId (COMIUペイ)', async () => {
    const updateMany = jest.fn();
    const ctrl = makeConnectCtrl({ id: 'tenant-1' }, updateMany);
    const req = withEvent({
      type: 'checkout.session.expired',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_link_expired',
          metadata: { tenantId: 'tenant-1' }, // reservationId なし
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(updateMany).not.toHaveBeenCalled();
  });

  it('prevents double processing via waiting_payment guard on Connect event reservation', async () => {
    const updateMany = jest.fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const ctrl = makeConnectCtrl({ id: 'tenant-1', name: 'Club A' }, updateMany);
    const event = {
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_dup',
          payment_status: 'paid',
          amount_total: 2000,
          payment_intent: 'pi_dup',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    };

    await ctrl.handleConnectWebhook(withEvent(event) as never, 'sig');
    await ctrl.handleConnectWebhook(withEvent(event) as never, 'sig');

    // waiting_payment条件付きの呼び出しは2回（各イベント1回）
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const guardedCalls = updateMany.mock.calls.filter(
      (call: any[]) => call[0]?.where?.status === ReservationStatus.waiting_payment,
    );
    expect(guardedCalls).toHaveLength(2);
  });
});

describe('StripeWebhookController FONE webhook', () => {
  const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

  function makeFoneCtrl(prisma: Record<string, unknown>) {
    // FONE ハンドラは this.stripe.constructEvent() を使うため、StripeService mock を注入する
    const stripeService = { constructEvent: mockConstructEvent };
    return new StripeWebhookController(stripeService as never, prisma as never, mockLineMessaging as never);
  }

  function makeFonePrisma(overrides: Partial<{ webhookSecret: string | null }> = {}) {
    return {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-fone',
          stripeWebhookSecret: overrides.webhookSecret !== undefined
            ? overrides.webhookSecret
            : 'whsec_fone_test',
        }),
      },
      reservation: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('confirms reservation on checkout.session.completed with valid reservationId', async () => {
    const prisma = makeFonePrisma();
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      type: 'checkout.session.completed',
      data: {
        object: { id: 'cs_fone', metadata: { reservationId: VALID_UUID }, payment_intent: 'pi_test_123' },
      },
    });

    const result = await ctrl.handleWebhook('tenant-fone', req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(prisma.reservation.updateMany).toHaveBeenCalledWith({
      where: {
        id: VALID_UUID,
        tenantId: 'tenant-fone',
        status: ReservationStatus.waiting_payment,
      },
      data: {
        status: ReservationStatus.reserved,
        paidAt: expect.any(Date),
        paymentStatus: 'paid',
        stripePaymentIntentId: 'pi_test_123',
      },
    });
  });

  it('releases reservation slot on checkout.session.expired', async () => {
    const prisma = makeFonePrisma();
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      type: 'checkout.session.expired',
      data: { object: { metadata: { reservationId: VALID_UUID } } },
    });

    await ctrl.handleWebhook('tenant-fone', req as never, 'sig');

    expect(prisma.reservation.updateMany).toHaveBeenCalledWith({
      where: {
        id: VALID_UUID,
        tenantId: 'tenant-fone',
        status: ReservationStatus.waiting_payment,
      },
      data: { status: ReservationStatus.cancelled, paymentStatus: 'expired' },
    });
  });

  it('throws BadRequestException when webhook is not configured for tenant', async () => {
    const prisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue(null) },
      reservation: { updateMany: jest.fn() },
    };
    const ctrl = makeFoneCtrl(prisma);

    await expect(
      ctrl.handleWebhook('tenant-unknown', { rawBody: Buffer.from('{}') } as never, 'sig'),
    ).rejects.toThrow('Webhook not configured');

    expect(mockConstructEvent).not.toHaveBeenCalled();
    expect(prisma.reservation.updateMany).not.toHaveBeenCalled();
  });

  it('throws BadRequestException on invalid signature', async () => {
    mockConstructEvent.mockImplementationOnce(() => { throw new Error('invalid sig'); });
    const prisma = makeFonePrisma();
    const ctrl = makeFoneCtrl(prisma);

    await expect(
      ctrl.handleWebhook('tenant-fone', { rawBody: Buffer.from('{}') } as never, 'bad_sig'),
    ).rejects.toThrow('Webhook signature verification failed');

    expect(prisma.reservation.updateMany).not.toHaveBeenCalled();
  });

  it('prevents double processing via waiting_payment status guard', async () => {
    // 初回は count=1 (確定)、2回目は count=0 (すでに reserved なのでマッチせず)
    const updateMany = jest.fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-fone',
          stripeWebhookSecret: 'whsec_fone_test',
        }),
      },
      reservation: { updateMany },
    };
    const ctrl = makeFoneCtrl(prisma);
    const event = {
      type: 'checkout.session.completed',
      data: { object: { metadata: { reservationId: VALID_UUID }, payment_intent: 'pi_test' } },
    };

    await ctrl.handleWebhook('tenant-fone', withEvent(event) as never, 'sig');
    await ctrl.handleWebhook('tenant-fone', withEvent(event) as never, 'sig');

    expect(updateMany).toHaveBeenCalledTimes(2);
    for (const call of updateMany.mock.calls) {
      // where に status: waiting_payment が含まれるため、確定済み予約を上書きしない
      expect(call[0].where.status).toBe(ReservationStatus.waiting_payment);
    }
  });

  it('enforces tenantId constraint to prevent cross-tenant reservation updates', async () => {
    // tenant-b のWebhookに tenant-a の reservationId が含まれていても、
    // updateMany の where に tenantId: 'tenant-b' が入るため更新されない
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-b',
          stripeWebhookSecret: 'whsec_b_test',
        }),
      },
      reservation: { updateMany },
    };
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      type: 'checkout.session.completed',
      data: { object: { metadata: { reservationId: VALID_UUID }, payment_intent: 'pi_test' } },
    });

    await ctrl.handleWebhook('tenant-b', req as never, 'sig');

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 'tenant-b' }),
      }),
    );
  });

  it('ignores checkout.session.completed with invalid reservationId (non-UUID)', async () => {
    const prisma = makeFonePrisma();
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      type: 'checkout.session.completed',
      data: { object: { metadata: { reservationId: 'not-a-valid-uuid' }, payment_intent: 'pi_test' } },
    });

    const result = await ctrl.handleWebhook('tenant-fone', req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(prisma.reservation.updateMany).not.toHaveBeenCalled();
  });
});

// ─── Connect webhook: サブスク会員 ─────────────────────────────────────────────

function makeConnectEnv() {
  return {
    STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect',
    STRIPE_BILLING_SECRET_KEY: 'sk_test_billing',
  };
}

function makeConnectPrisma(overrides: Record<string, unknown> = {}) {
  return {
    tenant: {
      findFirst: jest.fn().mockResolvedValue({ id: 'tenant-a', name: 'テスト団体' }),
    },
    reservation: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    memberSubscription: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    ...overrides,
  };
}

function makeConnectCtrl(prisma: Record<string, unknown>) {
  const stripe = { cancelSubscription: jest.fn().mockResolvedValue({}) };
  return new StripeWebhookController(stripe as never, prisma as never, mockLineMessaging as never);
}

describe('StripeWebhookController Connect webhook: サブスク会員', () => {
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env, ...makeConnectEnv() };
  });

  afterEach(() => {
    process.env = env;
  });

  // ─── ① 初回決済成功でのみ会員資格をactive化 ────────────────────────────────

  it('① payment_status=paid: MemberSubscriptionをactiveで作成する', async () => {
    const prisma = makeConnectPrisma();
    const ctrl = makeConnectCtrl(prisma);
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_test',
      data: {
        object: {
          id: 'cs_test',
          mode: 'subscription',
          payment_status: 'paid',
          subscription: 'sub_new_123',
          customer: 'cus_test',
          metadata: {
            type: 'member_subscription',
            memberId: 'member-1',
            planId: 'plan-1',
            tenantId: 'tenant-a',
          },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(prisma.memberSubscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { memberId_planId: { memberId: 'member-1', planId: 'plan-1' } },
        create: expect.objectContaining({ status: 'active', stripeSubscriptionId: 'sub_new_123' }),
        update: expect.objectContaining({ status: 'active', stripeSubscriptionId: 'sub_new_123' }),
      }),
    );
  });

  it('① payment_status=no_payment_required: 会員登録しない（トライアル等）', async () => {
    const prisma = makeConnectPrisma();
    const ctrl = makeConnectCtrl(prisma);
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_test',
      data: {
        object: {
          id: 'cs_test',
          mode: 'subscription',
          payment_status: 'no_payment_required',
          subscription: 'sub_trial_123',
          metadata: {
            type: 'member_subscription',
            memberId: 'member-1',
            planId: 'plan-1',
            tenantId: 'tenant-a',
          },
        },
      },
    });

    const result = await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(prisma.memberSubscription.upsert).not.toHaveBeenCalled();
  });

  // ─── ② 二重契約防止: 旧Stripeサブスクのキャンセル ───────────────────────────

  it('② 既存の別Stripeサブスクがある場合に旧サブスクをキャンセルする', async () => {
    const prisma = makeConnectPrisma({
      memberSubscription: {
        findUnique: jest.fn().mockResolvedValue({
          stripeSubscriptionId: 'sub_old_456',
        }),
        upsert: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const stripe = { cancelSubscription: jest.fn().mockResolvedValue({}) };
    const ctrl = new StripeWebhookController(stripe as never, prisma as never, mockLineMessaging as never);
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_test',
      data: {
        object: {
          id: 'cs_test',
          mode: 'subscription',
          payment_status: 'paid',
          subscription: 'sub_new_789',
          customer: 'cus_test',
          metadata: {
            type: 'member_subscription',
            memberId: 'member-1',
            planId: 'plan-1',
            tenantId: 'tenant-a',
          },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(stripe.cancelSubscription).toHaveBeenCalledWith('acct_connect_test', 'sub_old_456');
    expect(prisma.memberSubscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ stripeSubscriptionId: 'sub_new_789' }),
      }),
    );
  });

  it('② 同じStripeサブスクID（冪等再送）は旧サブスクをキャンセルしない', async () => {
    const prisma = makeConnectPrisma({
      memberSubscription: {
        findUnique: jest.fn().mockResolvedValue({ stripeSubscriptionId: 'sub_same' }),
        upsert: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const stripe = { cancelSubscription: jest.fn().mockResolvedValue({}) };
    const ctrl = new StripeWebhookController(stripe as never, prisma as never, mockLineMessaging as never);
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_test',
      data: {
        object: {
          id: 'cs_test',
          mode: 'subscription',
          payment_status: 'paid',
          subscription: 'sub_same',
          customer: 'cus_test',
          metadata: {
            type: 'member_subscription',
            memberId: 'member-1',
            planId: 'plan-1',
            tenantId: 'tenant-a',
          },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(stripe.cancelSubscription).not.toHaveBeenCalled();
  });

  // ─── 別団体への誤紐付け防止 ──────────────────────────────────────────────────

  it('metadata.tenantId と accountId が一致しない場合は登録しない', async () => {
    const prisma = makeConnectPrisma({
      tenant: {
        // tenant-b の accountId は acct_connect_test と一致しない (別団体)
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });
    const ctrl = makeConnectCtrl(prisma);
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_test',
      data: {
        object: {
          mode: 'subscription',
          payment_status: 'paid',
          subscription: 'sub_123',
          metadata: {
            type: 'member_subscription',
            memberId: 'member-1',
            planId: 'plan-1',
            tenantId: 'tenant-other',
          },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(prisma.memberSubscription.upsert).not.toHaveBeenCalled();
  });

  // ─── 月額更新 ────────────────────────────────────────────────────────────────

  it('月額更新: customer.subscription.updatedでperiod_endとstatusを更新する', async () => {
    const prisma = makeConnectPrisma();
    const ctrl = makeConnectCtrl(prisma);
    const nextPeriodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
    const req = withEvent({
      type: 'customer.subscription.updated',
      account: 'acct_connect_test',
      data: {
        object: {
          id: 'sub_123',
          status: 'active',
          current_period_end: nextPeriodEnd,
          metadata: { memberId: 'member-1', planId: 'plan-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(prisma.memberSubscription.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { stripeSubscriptionId: 'sub_123' },
        data: expect.objectContaining({
          status: 'active',
          currentPeriodEnd: new Date(nextPeriodEnd * 1000),
        }),
      }),
    );
  });

  // ─── 支払い失敗 ──────────────────────────────────────────────────────────────

  it('支払い失敗: invoice.payment_failedでpast_dueに遷移する', async () => {
    const prisma = makeConnectPrisma();
    const ctrl = makeConnectCtrl(prisma);
    const req = withEvent({
      type: 'invoice.payment_failed',
      account: 'acct_connect_test',
      data: { object: { subscription: 'sub_123' } },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(prisma.memberSubscription.updateMany).toHaveBeenCalledWith({
      where: { stripeSubscriptionId: 'sub_123', status: 'active' },
      data: { status: 'past_due' },
    });
  });

  // ─── ③ 支払い失敗後の復旧 ────────────────────────────────────────────────────

  it('③ invoice.paid: past_dueからactiveに復旧する', async () => {
    const prisma = makeConnectPrisma();
    const ctrl = makeConnectCtrl(prisma);
    const req = withEvent({
      type: 'invoice.paid',
      account: 'acct_connect_test',
      data: { object: { subscription: 'sub_123' } },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(prisma.memberSubscription.updateMany).toHaveBeenCalledWith({
      where: { stripeSubscriptionId: 'sub_123', status: { in: ['past_due', 'incomplete'] } },
      data: { status: 'active' },
    });
  });

  it('③ invoice.paid後にcustomer.subscription.updatedが届いても二重反映なし（冪等）', async () => {
    // invoice.paid と subscription.updated は独立したハンドラ — どちらが先に来ても active を維持
    const prisma = makeConnectPrisma();
    const ctrl = makeConnectCtrl(prisma);
    const nextPeriodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;

    const invoiceReq = withEvent({
      type: 'invoice.paid',
      account: 'acct_connect_test',
      data: { object: { subscription: 'sub_123' } },
    });
    await ctrl.handleConnectWebhook(invoiceReq as never, 'sig');

    const subReq = withEvent({
      type: 'customer.subscription.updated',
      account: 'acct_connect_test',
      data: {
        object: {
          id: 'sub_123',
          status: 'active',
          current_period_end: nextPeriodEnd,
          metadata: { memberId: 'member-1', planId: 'plan-1' },
        },
      },
    });
    await ctrl.handleConnectWebhook(subReq as never, 'sig');

    // 両方ともactiveへの更新: 有害な副作用なし
    const calls = (prisma.memberSubscription.updateMany as jest.Mock).mock.calls;
    expect(calls.length).toBe(2);
    expect(calls[0][0].data.status).toBe('active');
    expect(calls[1][0].data.status).toBe('active');
  });

  // ─── 解約 ───────────────────────────────────────────────────────────────────

  it('解約: customer.subscription.deletedでcancelledに遷移する', async () => {
    const prisma = makeConnectPrisma();
    const ctrl = makeConnectCtrl(prisma);
    const req = withEvent({
      type: 'customer.subscription.deleted',
      account: 'acct_connect_test',
      data: { object: { id: 'sub_123', metadata: {} } },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(prisma.memberSubscription.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { stripeSubscriptionId: 'sub_123' },
        data: expect.objectContaining({ status: 'cancelled' }),
      }),
    );
  });
});

// ─── LINE決済完了通知: 重複防止 ─────────────────────────────────────────────────

describe('StripeWebhookController LINE決済通知 - 重複防止', () => {
  const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env, STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect_test', STRIPE_BILLING_SECRET_KEY: 'sk_test_billing' };
  });
  afterEach(() => { process.env = env; });

  it('paymentNotifiedAt が既に設定されている予約には LINE 通知を送らない', async () => {
    const findFirst = jest.fn()
      .mockResolvedValueOnce({ id: 'tenant-1', name: 'Club A' })
      .mockResolvedValueOnce({
        id: VALID_UUID,
        paymentNotifiedAt: new Date(),
        memberId: 'member-1',
        eventId: 'event-1',
      });
    const ctrl = new StripeWebhookController(
      mockStripeService as never,
      {
        tenant: { findFirst },
        reservation: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findFirst,
        },
      } as never,
      mockLineMessaging as never,
    );
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_test',
          payment_status: 'paid',
          amount_total: 2000,
          payment_intent: 'pi_test',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(mockLineMessaging.sendPaymentComplete).not.toHaveBeenCalled();
  });

  it('paymentNotifyEnabled=false のイベントでは通知しない', async () => {
    const findFirst = jest.fn()
      .mockResolvedValueOnce({ id: 'tenant-1', name: 'Club A' })
      .mockResolvedValueOnce({
        id: VALID_UUID,
        paymentNotifiedAt: null,
        memberId: 'member-1',
        eventId: 'event-1',
      });
    const findUnique = jest.fn()
      .mockResolvedValueOnce({ id: 'event-1', paymentNotifyEnabled: false, paymentNotifyTemplate: null, title: 'テスト' })
      .mockResolvedValueOnce({ id: 'member-1', lineUserId: 'U_test' })
      .mockResolvedValueOnce({ id: 'tenant-1', lineChannelAccessToken: 'token' });
    const update = jest.fn().mockResolvedValue({});
    const ctrl = new StripeWebhookController(
      mockStripeService as never,
      {
        tenant: { findFirst },
        reservation: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findFirst,
          update,
        },
        event: { findUnique },
        member: { findUnique },
      } as never,
      mockLineMessaging as never,
    );
    const req = withEvent({
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_test',
          payment_status: 'paid',
          amount_total: 2000,
          payment_intent: 'pi_test',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(mockLineMessaging.sendPaymentComplete).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
