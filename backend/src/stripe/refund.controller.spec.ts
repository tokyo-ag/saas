import { BadRequestException, ConflictException } from '@nestjs/common';
import { RefundController } from './refund.controller';

describe('RefundController', () => {
  function makeReservation(overrides: Record<string, unknown> = {}) {
    return {
      id: 'res-id',
      stripePaymentIntentId: 'pi_test_123',
      finalPrice: 2000,
      paidAt: new Date(),
      applicationFeeAmount: null,
      stripeApplicationFeeId: null,
      ...overrides,
    };
  }

  function makeTenant(overrides: Record<string, unknown> = {}) {
    return {
      stripeAccountId: 'acct_connect_123',
      stripeSecretKey: null,
      ...overrides,
    };
  }

  function makePrisma(
    reservation: ReturnType<typeof makeReservation> | null,
    tenant: ReturnType<typeof makeTenant> | null,
    alreadyRefunded = 0,
    updateResult?: Record<string, unknown>,
  ) {
    // Track pre-inserted amount from $executeRaw INSERT call
    let preInsertedAmount = 0;

    // $transaction mock: runs the callback with a tx that has FOR UPDATE and queryRaw
    const txMock = {
      $executeRaw: jest.fn().mockImplementation((...args: unknown[]) => {
        // Extract amount from INSERT call (5th positional parameter in tagged template)
        const tpl = args[0] as TemplateStringsArray;
        const vals = args.slice(1) as unknown[];
        if (tpl?.[0]?.includes?.('INSERT INTO refunds')) {
          preInsertedAmount = vals[3] as number;
        }
        return Promise.resolve(1);
      }),
      $queryRaw: jest.fn().mockResolvedValue([{ total: alreadyRefunded }]),
    };
    const transactionMock = jest.fn().mockImplementation(async (cb: (tx: typeof txMock) => Promise<unknown>) => {
      return cb(txMock);
    });

    return {
      $transaction: transactionMock,
      _txMock: txMock,
      reservation: {
        findFirst: jest.fn().mockResolvedValue(reservation),
      },
      tenant: {
        findUnique: jest.fn().mockResolvedValue(tenant),
      },
      refund: {
        findMany: jest.fn().mockResolvedValue([]),
        delete: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockImplementation(({ where, data }) =>
          Promise.resolve({ id: where.id ?? 'refund-id', amount: preInsertedAmount, ...(updateResult ?? {}), ...data }),
        ),
      },
    };
  }

  function makeStripe(refundResult = { id: 're_test_123', status: 'succeeded' }) {
    return {
      createRefund: jest.fn().mockResolvedValue(refundResult),
      createApplicationFeeRefund: jest.fn().mockResolvedValue({ id: 'fee_re_123' }),
    };
  }

  function makeCtrl(
    reservation: ReturnType<typeof makeReservation> | null,
    tenant: ReturnType<typeof makeTenant> | null,
    stripeOverride?: ReturnType<typeof makeStripe>,
    alreadyRefunded = 0,
  ) {
    const prisma = makePrisma(reservation, tenant, alreadyRefunded);
    const stripe = stripeOverride ?? makeStripe();
    const appFee = { getEffectiveFeeConfig: jest.fn(), calculateFeeAmount: jest.fn().mockReturnValue(0) };
    const ctrl = new RefundController(stripe as never, prisma as never, appFee as never);
    return { ctrl, prisma, stripe };
  }

  it('creates refund successfully for Connect mode tenant', async () => {
    const { ctrl } = makeCtrl(makeReservation(), makeTenant());

    const result = await ctrl.createRefund('tenant-id', 'admin-id', {
      reservationId: 'res-id',
      amount: 1000,
      reason: 'キャンセル',
    });

    expect(result.stripeRefundId).toBe('re_test_123');
    expect(result.amount).toBe(1000);
  });

  it('throws BadRequestException when reservation not found', async () => {
    const { ctrl } = makeCtrl(null, makeTenant());

    await expect(
      ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'nonexistent', amount: 500 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when reservation has no payment record', async () => {
    const r = makeReservation({ paidAt: null, stripePaymentIntentId: null });
    const { ctrl } = makeCtrl(r, makeTenant());

    await expect(
      ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 500 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException for invalid amount', async () => {
    const { ctrl } = makeCtrl(makeReservation(), makeTenant());

    await expect(
      ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 0 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when refund amount exceeds finalPrice', async () => {
    // finalPrice = 2000, alreadyRefunded = 0, 返金額 2001 → 超過
    const { ctrl } = makeCtrl(makeReservation({ finalPrice: 2000 }), makeTenant(), undefined, 0);
    await expect(
      ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 2001 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when partial refund already applied and new amount exceeds remainder', async () => {
    // finalPrice = 2000, alreadyRefunded = 1500, 新規返金 600 → 残額500を超過
    const { ctrl } = makeCtrl(makeReservation({ finalPrice: 2000 }), makeTenant(), undefined, 1500);
    await expect(
      ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 600 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows partial refund within remaining balance', async () => {
    // finalPrice = 2000, alreadyRefunded = 1500, 新規返金 500 → ちょうど残額内
    const { ctrl } = makeCtrl(makeReservation({ finalPrice: 2000 }), makeTenant(), undefined, 1500);
    const result = await ctrl.createRefund('tenant-id', 'admin-id', {
      reservationId: 'res-id',
      amount: 500,
    });
    expect(result.amount).toBe(500);
  });

  it('passes idempotency key to stripe createRefund (UUID-based, not amount-based)', async () => {
    const { ctrl, stripe } = makeCtrl(makeReservation(), makeTenant());
    await ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 1000 });
    expect(stripe.createRefund).toHaveBeenCalledWith(
      'pi_test_123',
      1000,
      expect.objectContaining({ idempotencyKey: expect.stringMatching(/^refund-[0-9a-f-]{36}$/) }),
    );
  });

  it('throws ConflictException on duplicate stripeRefundId (P2002)', async () => {
    const { ctrl, prisma } = makeCtrl(makeReservation(), makeTenant());
    (prisma.refund.update as jest.Mock).mockRejectedValue({ code: 'P2002' });

    await expect(
      ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 1000 }),
    ).rejects.toThrow(ConflictException);
  });

  it('REFUND-RETRY-01: deletes pending record on explicit Stripe rejection (StripeInvalidRequestError)', async () => {
    const explicitError = new Error('No such payment_intent');
    (explicitError as any).constructor = { name: 'StripeInvalidRequestError' };
    Object.defineProperty(explicitError, 'constructor', { value: { name: 'StripeInvalidRequestError' } });
    const stripeErr = makeStripe();
    (stripeErr.createRefund as jest.Mock).mockRejectedValue(explicitError);
    const { ctrl, prisma } = makeCtrl(makeReservation(), makeTenant(), stripeErr);
    await expect(ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 1000 }))
      .rejects.toThrow(BadRequestException);
    expect(prisma.refund.delete).toHaveBeenCalled();
  });

  it('REFUND-RETRY-01: preserves pending record on Stripe connection error (possible success)', async () => {
    const connError = new Error('Connection timeout');
    // constructor.name is 'StripeConnectionError', not in explicit list
    const stripeErr = makeStripe();
    (stripeErr.createRefund as jest.Mock).mockRejectedValue(connError);
    const { ctrl, prisma } = makeCtrl(makeReservation(), makeTenant(), stripeErr);
    await expect(ctrl.createRefund('tenant-id', 'admin-id', { reservationId: 'res-id', amount: 1000 }))
      .rejects.toThrow(BadRequestException);
    expect(prisma.refund.delete).not.toHaveBeenCalled();
  });
  it('lists refunds filtered by tenantId', async () => {
    const { ctrl, prisma } = makeCtrl(makeReservation(), makeTenant());

    await ctrl.listRefunds('tenant-id');

    expect(prisma.refund.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant-id' },
      }),
    );
  });
});
