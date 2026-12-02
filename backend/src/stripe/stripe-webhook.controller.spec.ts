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
