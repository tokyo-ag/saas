import { ServiceUnavailableException } from '@nestjs/common';
import { Plan, ReservationStatus } from '@prisma/client';
import { StripeWebhookController } from './stripe-webhook.controller';

/** LEASE-01: randomUUID をモックしてownerTokenを固定値にする。
 *  tx.$queryRaw の FOR UPDATE モックが返す owner_token と一致させるため必須。
 *  jest.mock はホイストされるため定数参照不可 → リテラルで固定。 */
jest.mock('crypto', () => ({
  ...jest.requireActual('crypto'),
  randomUUID: jest.fn().mockReturnValue('mock-owner-token'),
}));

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
  cancelSubscription: jest.fn().mockResolvedValue(undefined),
};

/** Webhook冪等性テーブルのデフォルトモック（prisma側: tryClaimWebhookEvent / markEventFailed 用）
 * tx側の FOR UPDATE / markEventDone は makeCtrl / makeFoneCtrl 内で別途設定する */
function makeIdempotencyMocks() {
  return {
    $queryRaw: jest.fn().mockResolvedValue([{ owner_token: 'mock-owner-token' }]),
    $executeRaw: jest.fn().mockResolvedValue(1),
    stripeWebhookEvent: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
  };
}

/** 既に処理済みのイベント: $queryRaw が [] を返し findUnique が done を返す */
function makeAlreadyDoneMocks() {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(0),
    stripeWebhookEvent: {
      findUnique: jest.fn().mockResolvedValue({ status: 'done' }),
    },
  };
}

/** 他プロセスがアクティブ処理中: $queryRaw が [] を返し findUnique が processing を返す */
function makeActiveProcessingMocks() {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(0),
    stripeWebhookEvent: {
      findUnique: jest.fn().mockResolvedValue({ status: 'processing' }),
    },
  };
}

/** DB障害モック: $queryRaw が例外をthrowする */
function makeDbErrorMocks() {
  return {
    $queryRaw: jest.fn().mockRejectedValue(new Error('DB connection failed')),
    $executeRaw: jest.fn(),
    stripeWebhookEvent: {
      findUnique: jest.fn(),
    },
  };
}

/** 既に処理済みのイベントをシミュレートするモック (後方互換エイリアス) */
function makeAlreadyProcessedMocks() {
  return makeAlreadyDoneMocks();
}

/**
 * デフォルト予約モック。
 * - finalPrice: 2000 (テスト標準 amount_total と一致させ、amount照合をパスさせる)
 * - stripeCheckoutSessionId: null (Webhook/Session保存 競合のレースコンディション想定)
 *   → Session ID チェックはスキップされ、amount 照合のみ実施される
 * - paymentNotifiedAt: Date (sendPaymentNotifyIfEnabled を早期returnさせる)
 */
function makeReservationFindFirst(overrides: Record<string, unknown> = {}) {
  return jest.fn().mockResolvedValue({
    id: '550e8400-e29b-41d4-a716-446655440000',
    stripeCheckoutSessionId: null,
    finalPrice: 2000,
    status: 'waiting_payment',
    paymentNotifiedAt: new Date(),
    memberId: null,
    eventId: null,
    ...overrides,
  });
}

function makeCtrl(extraMocks: Record<string, unknown>) {
  // LEASE-01: $queryRaw は prisma（UPSERT claim）と tx（FOR UPDATE）で分離する
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { $queryRaw: extraQueryRaw, ...restExtraMocks } = extraMocks as any;

  // tx: FOR UPDATE 所有権確認 + markEventDone + 業務系モック
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tx: any = {
    $queryRaw: jest.fn().mockResolvedValue([{ owner_token: 'mock-owner-token' }]),
    $executeRaw: jest.fn().mockResolvedValue(1),
    ...restExtraMocks,
  };
  if (!tx.reservation?.findFirst) {
    tx.reservation = { findFirst: makeReservationFindFirst(), ...tx.reservation };
  }

  // prisma: tryClaimWebhookEvent + $transaction + tx外の操作（sendPaymentNotifyIfEnabled等）
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prisma: any = {
    ...makeIdempotencyMocks(),
    ...(extraQueryRaw ? { $queryRaw: extraQueryRaw } : {}),
    $transaction: jest.fn().mockImplementation(async (callback: (t: unknown) => unknown, _opts?: unknown) => callback(tx)),
    ...restExtraMocks,
  };
  if (!prisma.reservation?.findFirst) {
    prisma.reservation = { findFirst: makeReservationFindFirst(), ...prisma.reservation };
  }

  return new StripeWebhookController(mockStripeService as never, prisma as never, mockLineMessaging as never);
}

function withEvent(event: Record<string, unknown>) {
  mockConstructEvent.mockReturnValue(event);
  return { rawBody: Buffer.from('{}') };
}

// ─── Billing Webhook ───────────────────────────────────────────────────────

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
        id: 'evt_billing_1',
        livemode: false,
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_active', customer: 'cus_123' } },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

      expect(updateMany).toHaveBeenCalledWith({
        where: { stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_active' },
        data: { plan: Plan.free, stripeSubscriptionId: null, isIndexAllowed: false, portalListed: false },
      });
    });

    it('does NOT affect current subscription when old subscription is deleted (out-of-order)', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 0 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        id: 'evt_billing_2',
        livemode: false,
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_old', customer: 'cus_123' } },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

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
        id: 'evt_billing_3',
        livemode: false,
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
        id: 'evt_billing_4',
        livemode: false,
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
        id: 'evt_billing_5',
        livemode: false,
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

    it('duplicate events: second call returns early due to idempotency guard', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      // 1st call: $queryRaw returns claimed; 2nd call: returns [] then findUnique returns done
      const $queryRaw = jest.fn()
        .mockResolvedValueOnce([{ owner_token: 'tok-billing-dup' }])  // 1st: UPSERT claimed
        .mockResolvedValueOnce([])                                      // 2nd: UPSERT not claimed
        .mockResolvedValueOnce([{ status: 'done' }]);                  // 3rd: fallback status check
      const findUnique = jest.fn().mockResolvedValue({ status: 'done' });
      const idempotencyPrisma = {
        $queryRaw,
        $executeRaw: jest.fn().mockResolvedValue(1),
        stripeWebhookEvent: { findUnique },
      };
      const ctrl = makeCtrl({ ...idempotencyPrisma, tenant: { updateMany } });
      const event = {
        id: 'evt_billing_dup',
        livemode: false,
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

      // 2nd call is skipped by idempotency guard
      expect(updateMany).toHaveBeenCalledTimes(1);
    });

    it('ignores stale payment event for a replaced subscription (out-of-order)', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 0 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        id: 'evt_billing_6',
        livemode: false,
        type: 'invoice.payment_succeeded',
        data: {
          object: {
            customer: 'cus_123',
            subscription: 'sub_old',
            lines: { data: [{ price: { id: 'price_pro_123' } }] },
          },
        },
      });

      await ctrl.handleBillingWebhook(req as never, 'sig');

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
        id: 'evt_billing_7',
        livemode: false,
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
        data: { plan: Plan.free, stripeSubscriptionId: null, isIndexAllowed: false, portalListed: false },
      });
    });

    it('updates plan from Price ID on active status', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const ctrl = makeCtrl({ tenant: { updateMany } });
      const req = withEvent({
        id: 'evt_billing_8',
        livemode: false,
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
        id: 'evt_billing_9',
        livemode: false,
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

// ─── Connect Webhook (basic) ───────────────────────────────────────────────

describe('StripeWebhookController Connect webhook', () => {
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...env,
      STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect_test',
      STRIPE_BILLING_SECRET_KEY: 'sk_test_billing',
      STRIPE_CONNECT_SECRET_KEY: 'sk_test_connect',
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
    const req = withEvent({
      id: 'evt_connect_no_account',
      livemode: false,
      type: 'checkout.session.completed',
      data: { object: {} },
    });
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('ignores checkout.session.completed when payment_status is not paid', async () => {
    const findFirst = jest.fn();
    const ctrl = makeCtrl({ tenant: { findFirst } });
    const req = withEvent({
      id: 'evt_connect_unpaid',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_test', payment_status: 'unpaid', amount_total: 1000 } },
    });
    await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('ignores checkout.session.completed for unknown accountId', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const ctrl = makeCtrl({
      tenant: { findFirst },
      reservation: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    const req = withEvent({
      id: 'evt_connect_unknown',
      livemode: false,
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
      id: 'evt_connect_async_no_pay',
      livemode: false,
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
    const ctrl = makeCtrl({
      tenant: { findFirst },
      reservation: { findFirst: makeReservationFindFirst() },
    });
    const req = withEvent({
      id: 'evt_connect_async_ok',
      livemode: false,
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
      id: 'evt_connect_async_fail',
      livemode: false,
      type: 'checkout.session.async_payment_failed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_failed' } },
    });
    const result = await ctrl.handleConnectWebhook(req as never, 'sig');
    expect(result).toEqual({ received: true });
  });
});

// ─── Connect Webhook - event reservation handling ─────────────────────────

describe('StripeWebhookController Connect webhook - event reservation handling', () => {
  const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
  const env = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...env,
      STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_connect_test',
      STRIPE_BILLING_SECRET_KEY: 'sk_test_billing',
      STRIPE_CONNECT_SECRET_KEY: 'sk_test_connect',
    };
  });

  afterEach(() => {
    process.env = env;
  });

  function makeConnectCtrl(
    tenantResult: unknown,
    updateManyFn = jest.fn().mockResolvedValue({ count: 1 }),
    reservationFindFirstFn = makeReservationFindFirst(),
  ) {
    return makeCtrl({
      tenant: { findFirst: jest.fn().mockResolvedValue(tenantResult) },
      reservation: {
        updateMany: updateManyFn,
        findFirst: reservationFindFirstFn,  // verifyCheckoutSession + sendPaymentNotifyIfEnabled から呼ばれる
      },
    });
  }

  // ─── P1-3: 照合テスト ────────────────────────────────────────────────────

  it('TC-012: confirms event reservation on checkout.session.completed with valid reservationId', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const ctrl = makeConnectCtrl(
      { id: 'tenant-1', name: 'Club A' },
      updateMany,
      makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_connect' }),
    );
    const req = withEvent({
      id: 'evt_connect_ok',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_connect',
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'jpy',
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
      data: expect.objectContaining({
        status: ReservationStatus.reserved,
        paidAt: expect.any(Date),
        paymentStatus: 'paid',
        stripeCheckoutSessionId: 'cs_connect',
        stripePaymentIntentId: 'pi_connect_123',
      }),
    });
  });

  it('TC-012b: returns 503 when stripeCheckoutSessionId is null (session not yet stored)', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const ctrl = makeConnectCtrl(
      { id: 'tenant-1', name: 'Club A' },
      updateMany,
      makeReservationFindFirst({ stripeCheckoutSessionId: null }),
    );
    const req = withEvent({
      id: 'evt_connect_pending',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_connect_pending',
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'jpy',
          payment_intent: 'pi_pending',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    await expect(ctrl.handleConnectWebhook(req as never, 'sig'))
      .rejects.toThrow(ServiceUnavailableException);
    // updateMany で reserved に遷移しない
    expect(updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: ReservationStatus.reserved }) }),
    );
  });

  it('TC-013: records dispute and does NOT confirm when session ID mismatches stored value', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const reservationFindFirst = makeReservationFindFirst({
      stripeCheckoutSessionId: 'cs_different_session',  // 保存済みは別セッション
      finalPrice: 2000,
    });
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const ctrl = makeCtrl({
      $executeRaw,
      stripeWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue({ status: 'processing' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' }) },
      reservation: { updateMany, findFirst: reservationFindFirst },
    });
    const req = withEvent({
      id: 'evt_connect_id_mismatch',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_new_session',  // Webhookに来たのは新しいセッション
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'jpy',
          payment_intent: 'pi_new',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    const result = await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(result).toEqual({ received: true });
    // 予約は確定されない
    expect(updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ReservationStatus.reserved }),
      }),
    );
    // 照合失敗がstripe_payment_disputesに記録される（$executeRawで）
    const disputeInsert = $executeRaw.mock.calls.find(
      (call: unknown[]) => String(call[0]).includes('stripe_payment_disputes'),
    );
    expect(disputeInsert).toBeDefined();
  });

  it('TC-016: records dispute and does NOT confirm when amount mismatches finalPrice', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const reservationFindFirst = makeReservationFindFirst({
      stripeCheckoutSessionId: 'cs_connect_ok',
      finalPrice: 2000,  // DBには2000円
    });
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const ctrl = makeCtrl({
      $executeRaw,
      stripeWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue({ status: 'processing' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' }) },
      reservation: { updateMany, findFirst: reservationFindFirst },
    });
    const req = withEvent({
      id: 'evt_connect_amount_mismatch',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_connect_ok',
          payment_status: 'paid',
          amount_total: 1,  // 改ざんされた金額（1円）
          currency: 'jpy',
          payment_intent: 'pi_ok',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    const result = await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ReservationStatus.reserved }),
      }),
    );
    const disputeInsert = $executeRaw.mock.calls.find(
      (call: unknown[]) => String(call[0]).includes('stripe_payment_disputes'),
    );
    expect(disputeInsert).toBeDefined();
  });

  it('TC-017: records dispute when currency is not jpy', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const ctrl = makeCtrl({
      $executeRaw,
      stripeWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue({ status: 'processing' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' }) },
      reservation: { updateMany, findFirst: makeReservationFindFirst() },
    });
    const req = withEvent({
      id: 'evt_connect_currency',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_usd',
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'usd',  // JPYでない
          payment_intent: 'pi_usd',
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ReservationStatus.reserved }),
      }),
    );
    const disputeInsert = $executeRaw.mock.calls.find(
      (call: unknown[]) => String(call[0]).includes('stripe_payment_disputes'),
    );
    expect(disputeInsert).toBeDefined();
  });

  // ─── P2-1: 冪等性テスト ─────────────────────────────────────────────────

  it('TC-019: second identical event is skipped by idempotency guard', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    // 1st call: $queryRaw returns claimed; 2nd call: returns [] then findUnique returns done
    const $queryRaw = jest.fn()
      .mockResolvedValueOnce([{ owner_token: 'tok-connect-dup' }])  // 1st: UPSERT claimed
      .mockResolvedValueOnce([])                                      // 2nd: UPSERT not claimed
      .mockResolvedValueOnce([{ status: 'done' }]);                  // 3rd: fallback status check
    const findUnique = jest.fn().mockResolvedValue({ status: 'done' });
    const idempotencyPrisma = {
      $queryRaw,
      $executeRaw: jest.fn().mockResolvedValue(1),
      stripeWebhookEvent: { findUnique },
    };
    const ctrl = makeCtrl({
      ...idempotencyPrisma,
      tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' }) },
      reservation: { updateMany, findFirst: makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_dup' }) },
    });
    const event = {
      id: 'evt_dup_connect',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_dup',
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'jpy',
          payment_intent: null,  // fee fetchをスキップして updateMany 回数を確定させる
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    };

    await ctrl.handleConnectWebhook(withEvent(event) as never, 'sig');
    await ctrl.handleConnectWebhook(withEvent(event) as never, 'sig');

    // 2回目はskip → updateManyは1回のみ
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it('TC-022: different event IDs for same reservation do not double-confirm', async () => {
    // 2つの異なるEvent IDで同じreservationIdを処理しようとする
    // 2回目のupdateManyはwaiting_payment条件を満たさないため count=0
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    // P1: 予約に保存済みのSession IDを設定。cs_event1 と一致するので1件目は確定。
    // 2件目は cs_event2 ≠ cs_event1 → session_id_mismatch → updateMany 未呼び出し。
    const ctrl = makeConnectCtrl(
      { id: 'tenant-1', name: 'Club A' },
      updateMany,
      makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_event1' }),
    );
    const baseObject = {
      payment_status: 'paid',
      amount_total: 2000,
      currency: 'jpy',
      payment_intent: null,  // fee fetchをスキップして updateMany 回数を確定させる
      metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
    };

    // Event1: cs_event1 (session ID 一致 → 確定)
    await ctrl.handleConnectWebhook(withEvent({
      id: 'evt_first',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_event1', ...baseObject } },
    }) as never, 'sig');

    // Event2: cs_event2 (session ID 不一致 → dispute、updateMany 未呼び出し)
    await ctrl.handleConnectWebhook(withEvent({
      id: 'evt_second',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_event2', ...baseObject } },
    }) as never, 'sig');

    // 1回目のみ確定。2回目は session_id_mismatch で updateMany に到達しない。
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it('skips reservation update on checkout.session.completed without reservationId (COMIUペイ)', async () => {
    const updateMany = jest.fn();
    const ctrl = makeConnectCtrl({ id: 'tenant-1', name: 'Club A' }, updateMany);
    const req = withEvent({
      id: 'evt_connect_comiu',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_payment_link',
          payment_status: 'paid',
          amount_total: 1500,
          metadata: { tenantId: 'tenant-1' },
        },
      },
    });

    const result = await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('confirms event reservation on async_payment_succeeded', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    // amount_total: 3000 と一致させるために finalPrice: 3000 の予約モックを使用
    const ctrl = makeConnectCtrl(
      { id: 'tenant-1', name: 'Club B' },
      updateMany,
      makeReservationFindFirst({ finalPrice: 3000, stripeCheckoutSessionId: 'cs_async' }),
    );
    const req = withEvent({
      id: 'evt_connect_async',
      livemode: false,
      type: 'checkout.session.async_payment_succeeded',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_async',
          payment_status: 'paid',
          amount_total: 3000,
          currency: 'jpy',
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
      id: 'evt_connect_async_fail',
      livemode: false,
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
      id: 'evt_connect_expired',
      livemode: false,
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
      id: 'evt_connect_link_expired',
      livemode: false,
      type: 'checkout.session.expired',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_link_expired',
          metadata: { tenantId: 'tenant-1' },
        },
      },
    });

    await ctrl.handleConnectWebhook(req as never, 'sig');

    expect(updateMany).not.toHaveBeenCalled();
  });

  it('TC-022-guard: prevents double processing via waiting_payment guard on Connect event reservation', async () => {
    const updateMany = jest.fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const ctrl = makeConnectCtrl(
      { id: 'tenant-1', name: 'Club A' },
      updateMany,
      makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_dup' }),
    );
    const event = {
      id: 'evt_connect_dup',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: {
        object: {
          id: 'cs_dup',
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'jpy',
          payment_intent: null,  // fee fetchをスキップ
          metadata: { reservationId: VALID_UUID, tenantId: 'tenant-1' },
        },
      },
    };

    await ctrl.handleConnectWebhook(withEvent(event) as never, 'sig');
    await ctrl.handleConnectWebhook(withEvent(event) as never, 'sig');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const guardedCalls = updateMany.mock.calls.filter(
      (call: unknown[]) => (call[0] as Record<string, unknown>)?.where && (call[0] as { where: { status: string } }).where?.status === ReservationStatus.waiting_payment,
    );
    expect(guardedCalls).toHaveLength(2);
  });
  it('TC-EXT-01(active-processing): active processing → 503 (他プロセスが処理中)', async () => {
    const ctrl = makeCtrl({
      ...makeActiveProcessingMocks(),
      tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' }) },
    });
    const req = withEvent({
      id: 'evt_active',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_active', payment_status: 'paid', amount_total: 1000, metadata: {} } },
    });
    await expect(ctrl.handleConnectWebhook(req as never, 'sig'))
      .rejects.toThrow(ServiceUnavailableException);
  });

  it('TC-EXT-02: DB障害時は503を返す（200を返して処理成功と偽らない）', async () => {
    const ctrl = makeCtrl({
      ...makeDbErrorMocks(),
      tenant: { findFirst: jest.fn().mockResolvedValue({ id: 'tenant-1', name: 'Club A' }) },
    });
    const req = withEvent({
      id: 'evt_dberr',
      livemode: false,
      type: 'checkout.session.completed',
      account: 'acct_connect_123',
      data: { object: { id: 'cs_dberr', payment_status: 'paid', amount_total: 1000, metadata: {} } },
    });
    await expect(ctrl.handleConnectWebhook(req as never, 'sig'))
      .rejects.toThrow(ServiceUnavailableException);
  });
});

// ─── FONE (Direct) Webhook ─────────────────────────────────────────────────

describe('StripeWebhookController FONE webhook', () => {
  const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';

  function makeFoneCtrl(prismaMocks: Record<string, unknown>) {
    const stripeService = {
      constructEvent: mockConstructEvent,
      getPaymentIntentWithFees: mockStripeService.getPaymentIntentWithFees,
    };
    // LEASE-01: $queryRaw を prisma（UPSERT claim）と tx（FOR UPDATE）で分離する
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { $queryRaw: prismaQueryRaw, ...restPrismaMocks } = prismaMocks as any;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tx: any = {
      $queryRaw: jest.fn().mockResolvedValue([{ owner_token: 'mock-owner-token' }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      ...restPrismaMocks,
    };
    if (!tx.reservation?.findFirst) {
      tx.reservation = { findFirst: makeReservationFindFirst(), ...tx.reservation };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prisma: any = {
      ...(prismaQueryRaw ? { $queryRaw: prismaQueryRaw } : {}),
      $transaction: jest.fn().mockImplementation(async (callback: (t: unknown) => unknown, _opts?: unknown) => callback(tx)),
      ...restPrismaMocks,
    };
    if (!prisma.reservation?.findFirst) {
      prisma.reservation = { findFirst: makeReservationFindFirst(), ...prisma.reservation };
    }

    return new StripeWebhookController(stripeService as never, prisma as never, mockLineMessaging as never);
  }

  function makeFonePrisma(overrides: Partial<{ webhookSecret: string | null }> = {}) {
    return {
      ...makeIdempotencyMocks(),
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
        findFirst: makeReservationFindFirst(),  // sendPaymentNotifyIfEnabled から呼ばれる
      },
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('confirms reservation on checkout.session.completed with valid reservationId', async () => {
    const prisma = makeFonePrisma();
    // P1: stripeCheckoutSessionId must match webhook session.id for confirmation
    prisma.reservation.findFirst = makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_fone' });
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      id: 'evt_fone_ok',
      livemode: false,
      type: 'checkout.session.completed',
      data: {
        object: { id: 'cs_fone', payment_status: 'paid', currency: 'jpy', amount_total: 2000, metadata: { reservationId: VALID_UUID }, payment_intent: 'pi_test_123' },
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
        stripeCheckoutSessionId: 'cs_fone',
        stripePaymentIntentId: 'pi_test_123',
        paymentNotifyRetryAt: expect.any(Date),
      },
    });
  });

  it('A-3: stores cs_ in stripeCheckoutSessionId, NOT in stripePaymentIntentId', async () => {
    const prisma = makeFonePrisma();
    prisma.reservation.findFirst = makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_fone_only' });
    const ctrl = makeFoneCtrl(prisma);
    // payment_intent が null (cs_ しか来ない古いケース)
    const req = withEvent({
      id: 'evt_fone_no_pi',
      livemode: false,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_fone_only',
          payment_status: 'paid',
          currency: 'jpy',
          amount_total: 2000,
          metadata: { reservationId: VALID_UUID },
          payment_intent: null,
        },
      },
    });

    await ctrl.handleWebhook('tenant-fone', req as never, 'sig');

    expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          stripeCheckoutSessionId: 'cs_fone_only',
          stripePaymentIntentId: null,  // cs_ はPaymentIntentIdに入れない
        }),
      }),
    );
  });

  it('A-3: does NOT store cs_ in stripePaymentIntentId when payment_intent is cs_', async () => {
    const prisma = makeFonePrisma();
    prisma.reservation.findFirst = makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_fone_v2' });
    const ctrl = makeFoneCtrl(prisma);
    // 旧実装の問題: payment_intent フィールドに cs_ が入ってくるケース
    const req = withEvent({
      id: 'evt_fone_cs_as_pi',
      livemode: false,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_fone_v2',
          metadata: { reservationId: VALID_UUID },
          payment_status: 'paid',
          currency: 'jpy',
          amount_total: 2000,
          payment_intent: 'cs_should_not_go_to_pi',  // cs_ prefix
        },
      },
    });

    await ctrl.handleWebhook('tenant-fone', req as never, 'sig');

    expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          stripePaymentIntentId: null,  // cs_ prefix → null に変換
        }),
      }),
    );
  });

  it('TC-012b(Direct): returns 503 when stripeCheckoutSessionId is null (session not yet stored)', async () => {
    const prisma = makeFonePrisma();
    // null session ID — Webhook arrived before Checkout Session was saved
    prisma.reservation.findFirst = makeReservationFindFirst({ stripeCheckoutSessionId: null });
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      id: 'evt_fone_pending',
      livemode: false,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_fone_pending',
          payment_status: 'paid',
          currency: 'jpy',
          amount_total: 2000,
          metadata: { reservationId: VALID_UUID },
          payment_intent: 'pi_fone_pending',
        },
      },
    });

    await expect(ctrl.handleWebhook('tenant-fone', req as never, 'sig'))
      .rejects.toThrow(ServiceUnavailableException);
    expect(prisma.reservation.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: ReservationStatus.reserved }) }),
    );
  });

  it('releases reservation slot on checkout.session.expired', async () => {
    const prisma = makeFonePrisma();
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      id: 'evt_fone_expired',
      livemode: false,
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
      ...makeIdempotencyMocks(),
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

  it('TC-019: second identical Direct event is skipped by idempotency guard', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    // 1st call: $queryRaw returns claimed; 2nd call: returns [] then findUnique returns done
    const $queryRaw = jest.fn()
      .mockResolvedValueOnce([{ owner_token: 'tok-fone-dup' }])  // 1st: UPSERT claimed
      .mockResolvedValueOnce([])                                   // 2nd: UPSERT not claimed
      .mockResolvedValueOnce([{ status: 'done' }]);               // 3rd: fallback status check
    const findUnique = jest.fn().mockResolvedValue({ status: 'done' });
    const prisma = {
      $queryRaw,
      $executeRaw: jest.fn().mockResolvedValue(1),
      stripeWebhookEvent: { findUnique },
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-fone',
          stripeWebhookSecret: 'whsec_fone_test',
        }),
      },
      reservation: { updateMany, findFirst: makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_fone_dup' }) },
    };
    const ctrl = makeFoneCtrl(prisma);
    const event = {
      id: 'evt_fone_dup',
      livemode: false,
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_fone_dup', payment_status: 'paid', currency: 'jpy', amount_total: 2000, metadata: { reservationId: VALID_UUID }, payment_intent: 'pi_test' } },
    };

    await ctrl.handleWebhook('tenant-fone', withEvent(event) as never, 'sig');
    await ctrl.handleWebhook('tenant-fone', withEvent(event) as never, 'sig');

    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it('prevents double processing via waiting_payment status guard', async () => {
    const updateMany = jest.fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const prisma = {
      ...makeIdempotencyMocks(),
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-fone',
          stripeWebhookSecret: 'whsec_fone_test',
        }),
      },
      reservation: { updateMany, findFirst: makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_guard' }) },
    };
    const ctrl = makeFoneCtrl(prisma);
    const event = {
      id: 'evt_fone_guard',
      livemode: false,
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_guard', payment_status: 'paid', currency: 'jpy', amount_total: 2000, metadata: { reservationId: VALID_UUID }, payment_intent: 'pi_test' } },
    };

    await ctrl.handleWebhook('tenant-fone', withEvent(event) as never, 'sig');
    await ctrl.handleWebhook('tenant-fone', withEvent(event) as never, 'sig');

    expect(updateMany).toHaveBeenCalledTimes(2);
    for (const call of updateMany.mock.calls) {
      expect((call[0] as { where: { status: string } }).where.status).toBe(ReservationStatus.waiting_payment);
    }
  });

  it('enforces tenantId constraint to prevent cross-tenant reservation updates', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      ...makeIdempotencyMocks(),
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-b',
          stripeWebhookSecret: 'whsec_b_test',
        }),
      },
      reservation: { updateMany, findFirst: makeReservationFindFirst({ stripeCheckoutSessionId: 'cs_cross' }) },
    };
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      id: 'evt_fone_cross',
      livemode: false,
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_cross', payment_status: 'paid', currency: 'jpy', amount_total: 2000, metadata: { reservationId: VALID_UUID }, payment_intent: 'pi_test' } },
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
      id: 'evt_fone_invalid',
      livemode: false,
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_inv', metadata: { reservationId: 'not-a-valid-uuid' }, payment_intent: 'pi_test' } },
    });

    const result = await ctrl.handleWebhook('tenant-fone', req as never, 'sig');

    expect(result).toEqual({ received: true });
    expect(prisma.reservation.updateMany).not.toHaveBeenCalled();
  });

  it('TC-012(Direct): records dispute and does NOT confirm when session ID mismatches stored value', async () => {
    // DB に保存済みの stripeCheckoutSessionId と Webhook の session.id が不一致
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const reservationFindFirst = makeReservationFindFirst({
      stripeCheckoutSessionId: 'cs_stored_session',  // 保存済みのSession ID
      finalPrice: null,
    });
    const prisma = {
      ...makeIdempotencyMocks(),
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-fone',
          stripeWebhookSecret: 'whsec_fone_test',
        }),
      },
      reservation: { updateMany, findFirst: reservationFindFirst },
      $executeRaw,
    };
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      id: 'evt_fone_tc012',
      livemode: false,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_different_session',  // 保存済みと異なる Session ID
          payment_status: 'paid',
          currency: 'jpy',
          amount_total: 2000,
          metadata: { reservationId: VALID_UUID },
          payment_intent: null,
        },
      },
    });

    await ctrl.handleWebhook('tenant-fone', req as never, 'sig');

    // 予約は確定しない
    expect(updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ReservationStatus.reserved }),
      }),
    );
    // 監査レコードが作成される（recordPaymentDispute が呼ばれた）
    expect($executeRaw).toHaveBeenCalled();
  });

  it('TC-EXT-02: DB障害時は503を返す（200を返して処理成功と偽らない）', async () => {
    const prisma = {
      ...makeDbErrorMocks(),
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-fone',
          stripeWebhookSecret: 'whsec_fone_test',
        }),
      },
      reservation: { updateMany: jest.fn() },
    };
    const ctrl = makeFoneCtrl(prisma);
    const req = withEvent({
      id: 'evt_fone_dberr2',
      livemode: false,
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_fone_dberr2', metadata: { reservationId: '550e8400-e29b-41d4-a716-446655440000' }, payment_intent: 'pi_test' } },
    });
    await expect(ctrl.handleWebhook('tenant-fone', req as never, 'sig'))
      .rejects.toThrow(ServiceUnavailableException);
  });
});

