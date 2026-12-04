import { BadRequestException, ConflictException } from '@nestjs/common';
import { RefundController } from './refund.controller';

describe('RefundController', () => {
  function makeReservation(overrides: Record<string, unknown> = {}) {
    return {
      id: 'res-id',
      stripePaymentIntentId: 'pi_test_123',
      finalPrice: 2000,
      paidAt: new Date(),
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

  function makePrisma(reservation: ReturnType<typeof makeReservation> | null, tenant: ReturnType<typeof makeTenant> | null) {
    return {
      reservation: {
        findFirst: jest.fn().mockResolvedValue(reservation),
      },
      tenant: {
        findUnique: jest.fn().mockResolvedValue(tenant),
      },
      refund: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'refund-id', ...data }),
        ),
      },
    };
  }

  function makeStripe(refundResult = { id: 're_test_123', status: 'succeeded' }) {
    return {
      createRefund: jest.fn().mockResolvedValue(refundResult),
    };
  }

  function makeCtrl(
    reservation: ReturnType<typeof makeReservation> | null,
    tenant: ReturnType<typeof makeTenant> | null,
    stripeOverride?: ReturnType<typeof makeStripe>,
  ) {
    const prisma = makePrisma(reservation, tenant);
    const stripe = stripeOverride ?? makeStripe();
    const ctrl = new RefundController(stripe as never, prisma as never);
    return { ctrl, prisma, stripe };
  }

  it('creates refund successfully for Connect mode tenant', async () => {
    const { ctrl } = makeCtrl(makeReservation(), makeTenant());

    const result = await ctrl.createRefund('tenant-id', {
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
      ctrl.createRefund('tenant-id', { reservationId: 'nonexistent', amount: 500 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when reservation has no payment record', async () => {
    const r = makeReservation({ paidAt: null, stripePaymentIntentId: null });
    const { ctrl } = makeCtrl(r, makeTenant());

    await expect(
      ctrl.createRefund('tenant-id', { reservationId: 'res-id', amount: 500 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException for invalid amount', async () => {
    const { ctrl } = makeCtrl(makeReservation(), makeTenant());

    await expect(
      ctrl.createRefund('tenant-id', { reservationId: 'res-id', amount: 0 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws ConflictException on duplicate stripeRefundId (P2002)', async () => {
    const { ctrl, prisma } = makeCtrl(makeReservation(), makeTenant());
    (prisma.refund.create as jest.Mock).mockRejectedValue({ code: 'P2002' });

    await expect(
      ctrl.createRefund('tenant-id', { reservationId: 'res-id', amount: 1000 }),
    ).rejects.toThrow(ConflictException);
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
