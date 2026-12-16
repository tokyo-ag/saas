import { SchedulerService } from './scheduler.service';

describe('SchedulerService retryPaymentNotifications', () => {
  function makeReservation(overrides: Record<string, unknown> = {}) {
    return {
      id: 'res-id',
      tenantId: 'tenant-id',
      finalPrice: 2000,
      paymentNotifyRetryCount: 0,
      paymentNotifyRetryAt: new Date(Date.now() - 1000),
      event: {
        title: '交流会',
        paymentNotifyEnabled: true,
        paymentNotifyTemplate: null,
      },
      member: { lineUserId: 'U123' },
      ...overrides,
    };
  }

  function makePrisma(reservations: ReturnType<typeof makeReservation>[], claimCount = 1) {
    const prisma = {
      reservation: {
        findMany: jest.fn().mockResolvedValue(reservations),
        update: jest.fn().mockResolvedValue({}),
        // アトミック処理権取得: デフォルトは成功(count=1)
        updateMany: jest.fn().mockResolvedValue({ count: claimCount }),
      },
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          lineChannelAccessToken: 'token-abc',
        }),
      },
      event: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    return prisma;
  }

  it('marks reservation as notified on successful LINE send', async () => {
    const r = makeReservation();
    const prisma = makePrisma([r]);
    const lineMessaging = {
      sendPaymentComplete: jest.fn().mockResolvedValue(undefined),
      sendRemind: jest.fn(),
    };
    const service = new SchedulerService(prisma as never, lineMessaging as never, {} as never);

    await service.retryPaymentNotifications();

    expect(lineMessaging.sendPaymentComplete).toHaveBeenCalledWith(
      'token-abc',
      'U123',
      '交流会',
      2000,
      null,
      expect.any(String),
    );
    expect(prisma.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentNotifiedAt: expect.any(Date) }),
      }),
    );
  });

  it('increments retryCount and sets next retryAt on LINE send failure', async () => {
    const r = makeReservation({ paymentNotifyRetryCount: 1 });
    const prisma = makePrisma([r]);
    const lineMessaging = {
      sendPaymentComplete: jest.fn().mockRejectedValue(new Error('LINE error')),
      sendRemind: jest.fn(),
    };
    const service = new SchedulerService(prisma as never, lineMessaging as never, {} as never);

    await service.retryPaymentNotifications();

    expect(prisma.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentNotifyRetryCount: 2,
          paymentNotifyRetryAt: expect.any(Date),
        }),
      }),
    );
  });

  it('sets failedAt when retryCount reaches max (3)', async () => {
    const r = makeReservation({ paymentNotifyRetryCount: 2 });
    const prisma = makePrisma([r]);
    const lineMessaging = {
      sendPaymentComplete: jest.fn().mockRejectedValue(new Error('LINE error')),
      sendRemind: jest.fn(),
    };
    const service = new SchedulerService(prisma as never, lineMessaging as never, {} as never);

    await service.retryPaymentNotifications();

    expect(prisma.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentNotifyRetryCount: 3,
          paymentNotifyFailedAt: expect.any(Date),
        }),
      }),
    );
  });

  it('skips reservations where paymentNotifyEnabled is false', async () => {
    const r = makeReservation({
      event: { title: '交流会', paymentNotifyEnabled: false, paymentNotifyTemplate: null },
    });
    const prisma = makePrisma([r]);
    const lineMessaging = {
      sendPaymentComplete: jest.fn(),
      sendRemind: jest.fn(),
    };
    const service = new SchedulerService(prisma as never, lineMessaging as never, {} as never);

    await service.retryPaymentNotifications();

    expect(lineMessaging.sendPaymentComplete).not.toHaveBeenCalled();
    expect(prisma.reservation.update).not.toHaveBeenCalled();
  });

  it('skips notification when another instance already claimed the lock (updateMany returns count=0)', async () => {
    const r = makeReservation();
    const prisma = makePrisma([r], 0); // クレーム失敗
    const lineMessaging = {
      sendPaymentComplete: jest.fn(),
      sendRemind: jest.fn(),
    };
    const service = new SchedulerService(prisma as never, lineMessaging as never, {} as never);

    await service.retryPaymentNotifications();

    expect(lineMessaging.sendPaymentComplete).not.toHaveBeenCalled();
    expect(prisma.reservation.update).not.toHaveBeenCalled();
  });

  it('P2: uses existing paymentNotifyRetryKey when already set (does not generate new one)', async () => {
    const existingKey = 'existing-retry-key-uuid';
    const r = makeReservation({
      paymentNotifyRetryKey: existingKey,
      paymentNotifyRetryKeyCreatedAt: new Date(Date.now() - 1000),
    });
    const prisma = makePrisma([r]);
    const lineMessaging = { sendPaymentComplete: jest.fn().mockResolvedValue(undefined), sendRemind: jest.fn() };
    const service = new SchedulerService(prisma as never, lineMessaging as never, {} as never);

    await service.retryPaymentNotifications();

    // Existing key is reused — sendPaymentComplete receives it
    expect(lineMessaging.sendPaymentComplete).toHaveBeenCalledWith(
      expect.any(String), expect.any(String), expect.any(String), expect.any(Number), null,
      existingKey,
    );
    // No new key was persisted (update called only once for paymentNotifiedAt)
    const keyPersistCall = prisma.reservation.update.mock.calls.find(
      (c: unknown[]) => (c[0] as Record<string, unknown>)?.data && ((c[0] as Record<string, Record<string, unknown>>).data)?.paymentNotifyRetryKey !== undefined
        && ((c[0] as Record<string, Record<string, unknown>>).data)?.paymentNotifyRetryKey !== existingKey,
    );
    expect(keyPersistCall).toBeUndefined();
  });

  it('uses optimistic lock: updateMany WHERE includes exact paymentNotifyRetryAt', async () => {
    const retryAt = new Date(Date.now() - 1000);
    const r = makeReservation({ paymentNotifyRetryAt: retryAt });
    const prisma = makePrisma([r]);
    const lineMessaging = { sendPaymentComplete: jest.fn().mockResolvedValue(undefined), sendRemind: jest.fn() };
    const service = new SchedulerService(prisma as never, lineMessaging as never, {} as never);

    await service.retryPaymentNotifications();

    expect(prisma.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: r.id,
          paymentNotifiedAt: null,
          paymentNotifyRetryAt: retryAt,
        }),
      }),
    );
  });
});

describe('SchedulerService retryPaymentNotifications — double-refund prevention', () => {
  it('queries only reservations without paymentNotifiedAt and within retryCount limit', async () => {
    const prisma = {
      reservation: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      tenant: { findUnique: jest.fn() },
      event: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
    };
    const service = new SchedulerService(prisma as never, {} as never, {} as never);

    await service.retryPaymentNotifications();

    expect(prisma.reservation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          paymentNotifiedAt: null,
          paymentNotifyRetryAt: expect.objectContaining({ lte: expect.any(Date) }),
          paymentNotifyRetryCount: expect.objectContaining({ lt: 3 }),
          paymentNotifyFailedAt: null,
        }),
      }),
    );
  });
});
