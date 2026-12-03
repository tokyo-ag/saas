import { Plan } from '@prisma/client';
import { StripeWebhookController } from './stripe-webhook.controller';

const mockConstructEvent = jest.fn();
jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    webhooks: { constructEvent: mockConstructEvent },
    subscriptions: { cancel: jest.fn() },
  })),
}));

function makeCtrl(prisma: Record<string, unknown>) {
  return new StripeWebhookController({} as never, prisma as never);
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
