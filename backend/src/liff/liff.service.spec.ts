import { LiffService } from './liff.service';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, ReservationStatus } from '@prisma/client';

const mockCreateCheckoutSession = jest.fn();

describe('LiffService reservation message preview', () => {
  it('uses the reservation template instead of the scheduled reminder template', async () => {
    const heldAt = new Date('2026-10-30T09:00:00.000Z');
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          reservationMessageTemplate: '団体の予約時テンプレート',
          reminderMessageTemplate: '団体の当日テンプレート',
        }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'event-id',
          title: '交流会',
          heldAt,
          endAt: null,
          location: '池袋',
          locationUrl: null,
          price: 1_000,
          priceMale: null,
          priceFemale: null,
          description: '予約時の説明',
          descriptionMale: null,
          descriptionFemale: null,
          maleDelayMinutes: null,
          reservationMessageTemplate: 'イベントの予約時テンプレート',
          reminderMessageTemplate: 'イベントの当日テンプレート',
        }),
      },
      member: {
        findUnique: jest.fn().mockResolvedValue({ gender: '女性' }),
      },
    };
    const lineMessaging = {
      composeReservationConfirmMessage: jest
        .fn()
        .mockReturnValue('予約時の案内'),
    };
    const service = new LiffService(
      prisma as never,
      lineMessaging as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.getReservationPreview('tenant-code', 'event-id', 'line-user-id'),
    ).resolves.toEqual({ text: '予約時の案内' });
    expect(lineMessaging.composeReservationConfirmMessage).toHaveBeenCalledWith(
      '交流会',
      heldAt,
      '池袋',
      1_000,
      '予約時の説明',
      'イベントの予約時テンプレート',
      expect.objectContaining({ gender: '女性' }),
    );
  });
});

describe('LiffService identity invariants', () => {
  const duplicateError = () =>
    new Prisma.PrismaClientKnownRequestError('duplicate', {
      code: 'P2002',
      clientVersion: 'test',
    });

  it('treats a concurrent second review as already submitted', async () => {
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
      },
      member: {
        findUnique: jest.fn().mockResolvedValue({ id: 'member-id' }),
      },
      tenantReview: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockRejectedValue(duplicateError()),
      },
    };
    const service = new LiffService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.submitTenantReview('tenant-code', 'line-user-id', {
        content: 'とても楽しかったです',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.member.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_lineUserId: {
          tenantId: 'tenant-id',
          lineUserId: 'line-user-id',
        },
      },
    });
  });

  it('keeps the LINE identity when profile fields change and rejects a concurrent reservation', async () => {
    const member = {
      id: 'member-id',
      blockedAt: null,
      gender: '女性',
    };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: true,
          requireGrade: true,
          requireGender: true,
        }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'event-id',
          title: '交流会',
          status: 'open',
          heldAt: new Date(Date.now() + 60_000),
          endAt: null,
          location: '池袋',
          locationUrl: null,
          capacity: 100,
          capacityMale: null,
          capacityFemale: null,
          paymentRequired: false,
          price: 1_000,
          priceMale: null,
          priceFemale: null,
          levelEnabled: false,
          notifyOnReserve: false,
        }),
      },
      bannedLineUser: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockRejectedValue(duplicateError()),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((callback: (tx: typeof prisma) => unknown) =>
        callback(prisma),
      ),
    });
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
    };
    const service = new LiffService(
      prisma as never,
      lineMessaging as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.createReservation('tenant-code', 'line-user-id', {
        eventId: 'event-id',
        name: '変更後の名前',
        grade: '大学2年',
        gender: '女性',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.member.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_lineUserId: {
            tenantId: 'tenant-id',
            lineUserId: 'line-user-id',
          },
        },
        update: expect.objectContaining({ name: '変更後の名前' }),
      }),
    );
  });

  it('treats a concurrent double-submit of the same reservation as a success, not an error', async () => {
    const member = {
      id: 'member-id',
      blockedAt: null,
      gender: '女性',
    };
    const winningReservation = {
      id: 'reservation-id',
      status: ReservationStatus.reserved,
    };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: true,
          requireGrade: true,
          requireGender: true,
        }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'event-id',
          title: '交流会',
          status: 'open',
          heldAt: new Date(Date.now() + 60_000),
          endAt: null,
          location: '池袋',
          locationUrl: null,
          capacity: 100,
          capacityMale: null,
          capacityFemale: null,
          paymentRequired: false,
          price: 1_000,
          priceMale: null,
          priceFemale: null,
          levelEnabled: false,
          notifyOnReserve: false,
        }),
      },
      bannedLineUser: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
      },
      reservation: {
        // 1回目（トランザクション内の事前チェック）はnull、2回目（P2002後の再取得）は
        // もう片方のリクエストが先に作った予約を返す、という競合シナリオを再現する。
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(winningReservation),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockRejectedValue(duplicateError()),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((callback: (tx: typeof prisma) => unknown) =>
        callback(prisma),
      ),
    });
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
    };
    const service = new LiffService(
      prisma as never,
      lineMessaging as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.createReservation('tenant-code', 'line-user-id', {
        eventId: 'event-id',
        name: '名前',
        grade: '大学2年',
        gender: '女性',
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        id: 'reservation-id',
        status: 'reserved',
        alreadyReserved: true,
      }),
    );
  });

  it('returns the existing reservation details instead of an error on a plain repeat submission', async () => {
    const member = {
      id: 'member-id',
      blockedAt: null,
      gender: '女性',
    };
    const existingReservation = {
      id: 'existing-reservation-id',
      status: ReservationStatus.reserved,
    };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: true,
          requireGrade: true,
          requireGender: true,
        }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'event-id',
          title: '交流会',
          status: 'open',
          heldAt: new Date(Date.now() + 60_000),
          endAt: null,
          location: '池袋',
          locationUrl: null,
          capacity: 100,
          capacityMale: null,
          capacityFemale: null,
          paymentRequired: false,
          price: 1_000,
          priceMale: null,
          priceFemale: null,
          levelEnabled: false,
          notifyOnReserve: true,
        }),
      },
      bannedLineUser: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(existingReservation),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn(),
        update: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((callback: (tx: typeof prisma) => unknown) =>
        callback(prisma),
      ),
    });
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
      sendReservationConfirm: jest.fn(),
    };
    const service = new LiffService(
      prisma as never,
      lineMessaging as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.createReservation('tenant-code', 'line-user-id', {
        eventId: 'event-id',
        name: '名前',
        grade: '大学2年',
        gender: '女性',
      }),
    ).resolves.toEqual({
      id: 'existing-reservation-id',
      status: ReservationStatus.reserved,
      waitlistOrder: null,
      alreadyReserved: true,
    });
    // 既に申し込み済みの場合は、新規予約の通知も予約の作成・更新も行わない。
    expect(prisma.reservation.create).not.toHaveBeenCalled();
    expect(prisma.reservation.update).not.toHaveBeenCalled();
    expect(lineMessaging.sendReservationConfirm).not.toHaveBeenCalled();
  });

  it('rejects a male reservation when the male capacity is full without creating a waitlist entry', async () => {
    const member = {
      id: 'member-id',
      blockedAt: null,
      gender: '男性',
    };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: true,
          requireGrade: true,
          requireGender: true,
        }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'event-id',
          title: '交流会',
          status: 'open',
          heldAt: new Date(Date.now() + 60_000),
          capacity: 100,
          capacityMale: 1,
          capacityFemale: 99,
          paymentRequired: false,
          price: 1_000,
          priceMale: null,
          priceFemale: null,
          levelEnabled: false,
          notifyOnReserve: true,
        }),
      },
      bannedLineUser: { findUnique: jest.fn().mockResolvedValue(null) },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(1),
        create: jest.fn(),
        update: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((callback: (tx: typeof prisma) => unknown) =>
        callback(prisma),
      ),
    });
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
      sendReservationConfirm: jest.fn(),
      sendWaitlistRegistered: jest.fn(),
    };
    const service = new LiffService(
      prisma as never,
      lineMessaging as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.createReservation('tenant-code', 'line-user-id', {
        eventId: 'event-id',
        name: '田中',
        grade: '大学2年',
        gender: '男性',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.reservation.create).not.toHaveBeenCalled();
    expect(lineMessaging.sendReservationConfirm).not.toHaveBeenCalled();
    expect(lineMessaging.sendWaitlistRegistered).not.toHaveBeenCalled();
  });

  it('lets an existing legacy waitlisted user claim a newly opened slot', async () => {
    const member = {
      id: 'member-id',
      blockedAt: null,
      gender: '男性',
    };
    const updatedReservation = {
      id: 'waitlisted-reservation',
      status: ReservationStatus.reserved,
      waitlistOrder: null,
    };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: true,
          requireGrade: true,
          requireGender: true,
        }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'event-id',
          title: '交流会',
          status: 'open',
          heldAt: new Date(Date.now() + 60_000),
          capacity: 100,
          capacityMale: 1,
          capacityFemale: 99,
          paymentRequired: false,
          price: 1_000,
          priceMale: null,
          priceFemale: null,
          levelEnabled: false,
          notifyOnReserve: false,
        }),
      },
      bannedLineUser: { findUnique: jest.fn().mockResolvedValue(null) },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'waitlisted-reservation',
          status: ReservationStatus.waitlisted,
        }),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(updatedReservation),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((callback: (tx: typeof prisma) => unknown) =>
        callback(prisma),
      ),
    });
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.createReservation('tenant-code', 'line-user-id', {
        eventId: 'event-id',
        name: '田中',
        grade: '大学2年',
        gender: '男性',
      }),
    ).resolves.toEqual({
      id: 'waitlisted-reservation',
      status: ReservationStatus.reserved,
      waitlistOrder: null,
      stripeCheckoutUrl: undefined,
      alreadyReserved: false,
    });
    expect(prisma.reservation.update).toHaveBeenCalledWith({
      where: { id: 'waitlisted-reservation' },
      data: expect.objectContaining({
        status: ReservationStatus.reserved,
        waitlistOrder: null,
      }),
    });
    expect(prisma.reservation.create).not.toHaveBeenCalled();
  });

  it('creates a reservation with an event row lock and keeps it successful when the LINE notification fails', async () => {
    const member = {
      id: 'member-id',
      blockedAt: null,
      gender: '女性',
    };
    const createdReservation = {
      id: 'reservation-id',
      status: ReservationStatus.reserved,
      waitlistOrder: null,
    };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: true,
          requireGrade: true,
          requireGender: true,
        }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'event-id',
          title: '交流会',
          status: 'open',
          heldAt: new Date(Date.now() + 60_000),
          endAt: null,
          location: '池袋',
          locationUrl: null,
          capacity: 100,
          capacityMale: null,
          capacityFemale: null,
          paymentRequired: false,
          price: 1_000,
          priceMale: null,
          priceFemale: null,
          description: null,
          descriptionMale: null,
          descriptionFemale: null,
          maleDelayMinutes: null,
          reservationMessageTemplate: null,
          levelEnabled: false,
          notifyOnReserve: true,
        }),
      },
      bannedLineUser: { findUnique: jest.fn().mockResolvedValue(null) },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue(createdReservation),
        update: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-id' }]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((callback: (tx: typeof prisma) => unknown) =>
        callback(prisma),
      ),
    });
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
      sendReservationConfirm: jest
        .fn()
        .mockRejectedValue(new Error('LINE API unavailable')),
    };
    const service = new LiffService(
      prisma as never,
      lineMessaging as never,
      {} as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.createReservation('tenant-code', 'line-user-id', {
        eventId: 'event-id',
        name: '田中',
        grade: '大学2年',
        gender: '女性',
      }),
    ).resolves.toEqual({
      id: 'reservation-id',
      status: ReservationStatus.reserved,
      waitlistOrder: null,
      stripeCheckoutUrl: undefined,
      alreadyReserved: false,
    });

    const lockQuery = prisma.$queryRaw.mock.calls[0][0] as {
      strings: string[];
    };
    const lockSql = lockQuery.strings.join('?');
    expect(lockSql).toContain('FROM "events"');
    expect(lockSql).toContain('FOR UPDATE');
    expect(lockSql).not.toContain('pg_advisory_xact_lock');
    expect(prisma.reservation.create).toHaveBeenCalledTimes(1);
    expect(lineMessaging.sendReservationConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('LiffService effectivePrice / advancePrice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateCheckoutSession.mockResolvedValue({
      id: 'cs_test_adv',
      url: 'https://checkout.stripe.test/advance',
    });
  });

  function makeEvent(overrides: Record<string, unknown> = {}) {
    return {
      id: 'event-id',
      title: '事前決済交流会',
      status: 'open',
      heldAt: new Date(Date.now() + 60_000),
      endAt: null,
      location: '渋谷',
      locationUrl: null,
      capacity: 100,
      capacityMale: null,
      capacityFemale: null,
      paymentRequired: true,
      paymentTiming: 'prepay',
      price: 2000,
      priceMale: null,
      priceFemale: null,
      advancePrice: 1500,
      bellApprovalRequired: false,
      levelEnabled: false,
      notifyOnReserve: false,
      description: null,
      descriptionMale: null,
      descriptionFemale: null,
      maleDelayMinutes: null,
      reservationMessageTemplate: null,
      ...overrides,
    };
  }

  function makePrisma(event: ReturnType<typeof makeEvent>) {
    const member = { id: 'member-id', blockedAt: null, gender: '男性' };
    const reservation = { id: 'res-id', status: ReservationStatus.waiting_payment, waitlistOrder: null };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: false,
          requireGrade: false,
          requireGender: false,
          stripeSecretKey: 'sk_test_fone_123',
        }),
      },
      event: { findFirst: jest.fn().mockResolvedValue(event) },
      bannedLineUser: { findUnique: jest.fn().mockResolvedValue(null) },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
        count: jest.fn().mockResolvedValue(0),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue(reservation),
        update: jest.fn().mockResolvedValue(reservation),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-id' }]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) => cb(prisma)),
    });
    return prisma;
  }

  function makeService(event: ReturnType<typeof makeEvent>) {
    return new LiffService(
      makePrisma(event) as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      { createCheckoutSession: mockCreateCheckoutSession } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );
  }

  it('uses advancePrice as the checkout session price when paymentTiming is prepay', async () => {
    const event = makeEvent({ advancePrice: 1500, price: 2000, paymentTiming: 'prepay' });
    const service = makeService(event);

    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });

    expect(result.stripeCheckoutUrl).toBe('https://checkout.stripe.test/advance');
    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      'sk_test_fone_123',
      expect.objectContaining({ price: 1500 }),
    );
  });

  it('falls back to basePrice when advancePrice is null', async () => {
    const event = makeEvent({ advancePrice: null, price: 2000, paymentTiming: 'prepay' });
    const service = makeService(event);

    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });

    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ price: 2000 }),
    );
  });

  it('falls back to basePrice when paymentTiming is not prepay', async () => {
    // paymentRequired=false (onsite) → status=reserved、Stripe session は作成されない
    const event = makeEvent({
      advancePrice: 1500,
      price: 2000,
      paymentTiming: 'onsite',
      paymentRequired: false,
    });
    const service = makeService(event);

    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });

    // onsite は決済不要 → waiting_payment にならない → Checkout Session 未作成
    expect(result.status).toBe(ReservationStatus.reserved);
    expect(result.stripeCheckoutUrl).toBeUndefined();
    expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
  });

  it('results in reserved status (no payment) when advancePrice is 0', async () => {
    // advancePrice=0 → effectivePrice=0 → paymentRequired && effectivePrice > 0 が false
    const event = makeEvent({ advancePrice: 0, price: 2000, paymentTiming: 'prepay', paymentRequired: true });
    const service = makeService(event);

    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });

    expect(result.status).toBe(ReservationStatus.reserved);
    expect(result.stripeCheckoutUrl).toBeUndefined();
    expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
  });

  it('gender door prices override flat advancePrice when advancePriceMale/Female not set', async () => {
    // priceMale=2000, priceFemale=1500, advancePrice=1200（古い一律値）
    // advancePriceMale/Female が未設定なら priceMale/Female を使う（1200 ではなく 2000）
    const event = makeEvent({
      advancePrice: 1200,
      price: null as unknown as number,
      priceMale: 2000,
      priceFemale: 1500,
      paymentTiming: 'prepay',
      paymentRequired: true,
    });
    const service = makeService(event);

    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });

    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ price: 2000 }),
    );
  });
  it("'both' + paymentChoice='advance' goes to Stripe checkout with advance price", async () => {
    const event = makeEvent({
      advancePrice: 1500,
      price: 2000,
      paymentTiming: 'both',
      paymentRequired: true,
    });
    const service = makeService(event);
    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
      paymentChoice: 'advance',
    });
    expect(result.stripeCheckoutUrl).toBe('https://checkout.stripe.test/advance');
    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      'sk_test_fone_123',
      expect.objectContaining({ price: 1500 }),
    );
  });

  it("'both' + paymentChoice='door' creates reserved status immediately without Stripe", async () => {
    const event = makeEvent({
      advancePrice: 1500,
      price: 2000,
      paymentTiming: 'both',
      paymentRequired: true,
    });
    const service = makeService(event);
    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
      paymentChoice: 'door',
    });
    expect(result.status).toBe(ReservationStatus.reserved);
    expect(result.stripeCheckoutUrl).toBeUndefined();
    expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
  });

  it("'both' without paymentChoice throws BadRequestException", async () => {
    const event = makeEvent({
      advancePrice: 1500,
      price: 2000,
      paymentTiming: 'both',
      paymentRequired: true,
    });
    const service = makeService(event);
    await expect(
      service.createReservation('tenant-id', 'line-user', {
        eventId: 'event-id',
        name: '田中',
        grade: '大学2年',
        gender: '男性',
      }),
    ).rejects.toThrow('支払い方法を選択してください');
  });

  it('uses advancePriceMale/Female when set for advance payment', async () => {
    const event = makeEvent({
      price: null as unknown as number,
      priceMale: 2000,
      priceFemale: 1500,
      advancePrice: null,
      advancePriceMale: 1800,
      advancePriceFemale: 1200,
      paymentTiming: 'prepay',
      paymentRequired: true,
    });
    const prisma = makePrisma(event);
    // 男性メンバー
    (prisma.member.findUnique as jest.Mock).mockResolvedValue({ id: 'member-id', blockedAt: null, gender: '男性' });
    (prisma.member.upsert as jest.Mock).mockResolvedValue({ id: 'member-id', blockedAt: null, gender: '男性' });
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      { createCheckoutSession: mockCreateCheckoutSession } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );
    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });
    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      'sk_test_fone_123',
      expect.objectContaining({ price: 1800 }),
    );
  });

  it('falls back to priceMale/Female when advancePriceMale/Female is null', async () => {
    const event = makeEvent({
      price: null as unknown as number,
      priceMale: 4000,
      priceFemale: 3000,
      advancePrice: 1000,
      advancePriceMale: null,
      advancePriceFemale: null,
      paymentTiming: 'prepay',
      paymentRequired: true,
    });
    const prisma = makePrisma(event);
    (prisma.member.findUnique as jest.Mock).mockResolvedValue({ id: 'member-id', blockedAt: null, gender: '男性' });
    (prisma.member.upsert as jest.Mock).mockResolvedValue({ id: 'member-id', blockedAt: null, gender: '男性' });
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      { createCheckoutSession: mockCreateCheckoutSession } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );
    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });
    // advancePriceMaleが未設定でもpriceMale=4000が使われる（advancePrice=1000ではない）
    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      'sk_test_fone_123',
      expect.objectContaining({ price: 4000 }),
    );
  });

  it('saves pricing snapshot (regularPrice, finalPrice, discountAmount) in reservation', async () => {
    const event = makeEvent({ advancePrice: 1500, price: 2000, paymentTiming: 'prepay', paymentRequired: true });
    const prisma = makePrisma(event);
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      { createCheckoutSession: mockCreateCheckoutSession } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );
    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });
    expect(prisma.reservation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          regularPrice: 2000,
          finalPrice: 1500,
          discountAmount: 500,
          paymentMethod: 'advance',
        }),
      }),
    );
  });

  it("'door' payment snapshot sets doorCollectionAmount", async () => {
    const event = makeEvent({ advancePrice: 1500, price: 2000, paymentTiming: 'both', paymentRequired: true });
    const service = makeService(event);
    const prisma = makePrisma(event);
    const svc = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      { createCheckoutSession: mockCreateCheckoutSession } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );
    await svc.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
      paymentChoice: 'door',
    });
    expect(prisma.reservation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentMethod: 'door',
          doorCollectionAmount: 2000,
          finalPrice: 2000,
          discountAmount: 0,
        }),
      }),
    );
  });
  it('free event (price=0, paymentRequired=false) creates reserved status without Stripe', async () => {
    const event = makeEvent({ price: 0, advancePrice: null, paymentRequired: false, paymentTiming: 'onsite' });
    const service = makeService(event);
    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });
    expect(result.status).toBe(ReservationStatus.reserved);
    expect(result.stripeCheckoutUrl).toBeUndefined();
    expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
  });

  it('bellApprovalRequired + prepay → pending_approval (no Stripe checkout yet)', async () => {
    const event = makeEvent({ price: 2000, advancePrice: 1500, paymentRequired: true, paymentTiming: 'prepay', bellApprovalRequired: true });
    const service = makeService(event);
    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });
    expect(result.status).toBe(ReservationStatus.pending_approval);
    expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
  });

  it('tenant isolation: event belonging to another tenant is not found', async () => {
    const event = makeEvent({ price: 2000, paymentRequired: true });
    const prisma = makePrisma(event);
    (prisma.tenant.findFirst as jest.Mock).mockResolvedValue(null);
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      { createCheckoutSession: mockCreateCheckoutSession } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );
    await expect(
      service.createReservation('other-tenant-id', 'line-user', {
        eventId: 'event-id',
        name: '田中',
        grade: '大学2年',
        gender: '男性',
      }),
    ).rejects.toThrow();
    expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
  });
});

describe('LiffService Connect mode checkout session', () => {
  const mockGetConnectAccount = jest.fn();
  const mockCreateConnectCheckoutSession = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetConnectAccount.mockResolvedValue({ charges_enabled: true, payouts_enabled: true });
    mockCreateConnectCheckoutSession.mockResolvedValue({
      id: 'cs_connect_test',
      url: 'https://checkout.stripe.test/connect',
    });
  });

  function makeConnectEvent() {
    return {
      id: 'event-id',
      title: 'Connect 交流会',
      status: 'open',
      heldAt: new Date(Date.now() + 60_000),
      endAt: null,
      location: '渋谷',
      locationUrl: null,
      capacity: 100,
      capacityMale: null,
      capacityFemale: null,
      paymentRequired: true,
      paymentTiming: 'prepay',
      price: 2000,
      priceMale: null,
      priceFemale: null,
      advancePrice: null,
      bellApprovalRequired: false,
      levelEnabled: false,
      notifyOnReserve: false,
      description: null,
      descriptionMale: null,
      descriptionFemale: null,
      maleDelayMinutes: null,
      reservationMessageTemplate: null,
    };
  }

  function makeConnectPrisma(tenantOverrides: Record<string, unknown> = {}) {
    const member = { id: 'member-id', blockedAt: null, gender: '男性' };
    const reservation = { id: 'res-id', status: ReservationStatus.waiting_payment, waitlistOrder: null };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: false,
          requireGrade: false,
          requireGender: false,
          stripeSecretKey: null,
          paymentMode: 'connect',
          stripeAccountId: 'acct_connect_test',
          ...tenantOverrides,
        }),
      },
      event: { findFirst: jest.fn().mockResolvedValue(makeConnectEvent()) },
      bannedLineUser: { findUnique: jest.fn().mockResolvedValue(null) },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
        count: jest.fn().mockResolvedValue(0),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue(reservation),
        update: jest.fn().mockResolvedValue(reservation),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-id' }]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) => cb(prisma)),
    });
    return prisma;
  }

  function makeConnectService(tenantOverrides: Record<string, unknown> = {}) {
    return new LiffService(
      makeConnectPrisma(tenantOverrides) as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      {
        createCheckoutSession: jest.fn(),
        getConnectAccount: mockGetConnectAccount,
        createConnectCheckoutSession: mockCreateConnectCheckoutSession,
        getConnectAccountCapabilities: jest.fn().mockResolvedValue({}),
      } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: '' }), calculateFeeAmount: () => 0 } as never,
    );
  }

  it('uses createConnectCheckoutSession for Connect mode tenant', async () => {
    const service = makeConnectService();

    const result = await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });

    expect(result.stripeCheckoutUrl).toBe('https://checkout.stripe.test/connect');
    expect(mockCreateConnectCheckoutSession).toHaveBeenCalledWith(
      'acct_connect_test',
      expect.objectContaining({ price: 2000, reservationId: 'res-id' }),
    );
  });

  it('saves stripeCheckoutSessionId (not stripePaymentIntentId) for Connect mode', async () => {
    const prisma = makeConnectPrisma();
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      {
        createCheckoutSession: jest.fn(),
        getConnectAccount: mockGetConnectAccount,
        createConnectCheckoutSession: mockCreateConnectCheckoutSession,
        getConnectAccountCapabilities: jest.fn().mockResolvedValue({}),
      } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: '' }), calculateFeeAmount: () => 0 } as never,
    );

    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      grade: '大学2年',
      gender: '男性',
    });

    expect(prisma.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripeCheckoutSessionId: 'cs_connect_test' }),
      }),
    );
    // stripePaymentIntentId は Connect モードでは更新しない
    expect(prisma.reservation.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripePaymentIntentId: expect.anything() }),
      }),
    );
  });

  it('throws immediately when paymentMode is connect but stripeAccountId is missing', async () => {
    const service = makeConnectService({ stripeAccountId: null });

    await expect(
      service.createReservation('tenant-id', 'line-user', {
        eventId: 'event-id',
        name: '田中',
        grade: '大学2年',
        gender: '男性',
      }),
    ).rejects.toThrow('Stripe Connect未連携');

    expect(mockCreateConnectCheckoutSession).not.toHaveBeenCalled();
  });

  it('throws and cancels reservation when Connect account is not charges_enabled', async () => {
    mockGetConnectAccount.mockResolvedValue({ charges_enabled: false, payouts_enabled: false });
    const prisma = makeConnectPrisma();
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      {
        createCheckoutSession: jest.fn(),
        getConnectAccount: mockGetConnectAccount,
        createConnectCheckoutSession: mockCreateConnectCheckoutSession,
        getConnectAccountCapabilities: jest.fn().mockResolvedValue({}),
      } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: '' }), calculateFeeAmount: () => 0 } as never,
    );

    await expect(
      service.createReservation('tenant-id', 'line-user', {
        eventId: 'event-id',
        name: '田中',
        grade: '大学2年',
        gender: '男性',
      }),
    ).rejects.toThrow('審査が完了していません');

    expect(mockCreateConnectCheckoutSession).not.toHaveBeenCalled();
    // 予約はキャンセル済みに変更される
    expect(prisma.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ReservationStatus.cancelled }),
      }),
    );
  });
});

describe('LiffService Flex Message routing', () => {
  function makeEvent(overrides: Record<string, unknown> = {}) {
    return {
      id: 'event-id',
      title: '交流会',
      status: 'open',
      heldAt: new Date(Date.now() + 60_000),
      endAt: null,
      location: '池袋',
      locationUrl: null,
      capacity: 100,
      capacityMale: null,
      capacityFemale: null,
      paymentRequired: false,
      price: 1_000,
      priceMale: null,
      priceFemale: null,
      imageUrl: null,
      description: null,
      descriptionMale: null,
      descriptionFemale: null,
      maleDelayMinutes: null,
      reservationMessageTemplate: null,
      levelEnabled: false,
      notifyOnReserve: true,
      flexMessageEnabled: false,
      ...overrides,
    };
  }

  function makePrisma(event: ReturnType<typeof makeEvent>, tenantCode: string | null) {
    const member = { id: 'member-id', blockedAt: null, gender: '女性' };
    const created = { id: 'res-id', status: ReservationStatus.reserved, waitlistOrder: null };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: false,
          requireGrade: false,
          requireGender: false,
          code: tenantCode,
        }),
      },
      event: { findFirst: jest.fn().mockResolvedValue(event) },
      bannedLineUser: { findUnique: jest.fn().mockResolvedValue(null) },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue(created),
        update: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-id' }]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) => cb(prisma)),
    });
    return prisma;
  }

  it('sends Flex message when FONE tenant and flexMessageEnabled is true', async () => {
    const event = makeEvent({ flexMessageEnabled: true });
    const prisma = makePrisma(event, '45801967');
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
      sendReservationConfirmFlex: jest.fn().mockResolvedValue(undefined),
      sendReservationConfirm: jest.fn().mockResolvedValue(undefined),
    };
    const service = new LiffService(prisma as never, lineMessaging as never, {} as never, {} as never, { getEffectiveFeeConfig: async () => ({ feeRate: 0, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never);

    await service.createReservation('tenant-code', 'line-user-id', { eventId: 'event-id', name: '田中' });

    expect(lineMessaging.sendReservationConfirmFlex).toHaveBeenCalledTimes(1);
    expect(lineMessaging.sendReservationConfirm).not.toHaveBeenCalled();
  });

  it('sends text message when FONE tenant and flexMessageEnabled is false', async () => {
    const event = makeEvent({ flexMessageEnabled: false });
    const prisma = makePrisma(event, '45801967');
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
      sendReservationConfirmFlex: jest.fn().mockResolvedValue(undefined),
      sendReservationConfirm: jest.fn().mockResolvedValue(undefined),
    };
    const service = new LiffService(prisma as never, lineMessaging as never, {} as never, {} as never, { getEffectiveFeeConfig: async () => ({ feeRate: 0, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never);

    await service.createReservation('tenant-code', 'line-user-id', { eventId: 'event-id', name: '田中' });

    expect(lineMessaging.sendReservationConfirm).toHaveBeenCalledTimes(1);
    expect(lineMessaging.sendReservationConfirmFlex).not.toHaveBeenCalled();
  });

  it('sends text message when non-FONE tenant even if flexMessageEnabled is true', async () => {
    const event = makeEvent({ flexMessageEnabled: true });
    const prisma = makePrisma(event, '18285255');
    const lineMessaging = {
      getLineProfile: jest.fn().mockResolvedValue(null),
      sendReservationConfirmFlex: jest.fn().mockResolvedValue(undefined),
      sendReservationConfirm: jest.fn().mockResolvedValue(undefined),
    };
    const service = new LiffService(prisma as never, lineMessaging as never, {} as never, {} as never, { getEffectiveFeeConfig: async () => ({ feeRate: 0, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never);

    await service.createReservation('tenant-code', 'line-user-id', { eventId: 'event-id', name: '田中' });

    expect(lineMessaging.sendReservationConfirm).toHaveBeenCalledTimes(1);
    expect(lineMessaging.sendReservationConfirmFlex).not.toHaveBeenCalled();
  });
});

describe('LiffService paymentStatus in pricingSnapshot', () => {
  const mockCreateCheckoutSession = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateCheckoutSession.mockResolvedValue({
      id: 'cs_ps_test',
      url: 'https://checkout.stripe.test/ps',
    });
  });

  function makeEvent(overrides: Record<string, unknown> = {}) {
    return {
      id: 'event-id',
      title: 'paymentStatusテスト',
      status: 'open',
      heldAt: new Date(Date.now() + 60_000),
      endAt: null,
      location: '渋谷',
      locationUrl: null,
      capacity: 100,
      capacityMale: null,
      capacityFemale: null,
      paymentRequired: true,
      paymentTiming: 'prepay',
      price: 2000,
      priceMale: null,
      priceFemale: null,
      advancePrice: null,
      bellApprovalRequired: false,
      levelEnabled: false,
      notifyOnReserve: false,
      description: null,
      descriptionMale: null,
      descriptionFemale: null,
      maleDelayMinutes: null,
      reservationMessageTemplate: null,
      ...overrides,
    };
  }

  function makePrismaAndService(event: ReturnType<typeof makeEvent>) {
    const member = { id: 'member-id', blockedAt: null, gender: '男性' };
    const createdReservation = {
      id: 'res-id',
      status: ReservationStatus.waiting_payment,
      waitlistOrder: null,
    };
    const prisma = {
      tenant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tenant-id' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'tenant-id',
          plan: 'standard',
          lineChannelAccessToken: 'token',
          requireName: false,
          requireGrade: false,
          requireGender: false,
          stripeSecretKey: 'sk_test_123',
        }),
      },
      event: { findFirst: jest.fn().mockResolvedValue(event) },
      bannedLineUser: { findUnique: jest.fn().mockResolvedValue(null) },
      member: {
        findUnique: jest.fn().mockResolvedValue(member),
        upsert: jest.fn().mockResolvedValue(member),
        count: jest.fn().mockResolvedValue(0),
      },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ ...createdReservation, ...data }),
        ),
        update: jest.fn().mockResolvedValue(createdReservation),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-id' }]),
    };
    Object.assign(prisma, {
      $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) => cb(prisma)),
    });
    const service = new LiffService(
      prisma as never,
      { getLineProfile: jest.fn().mockResolvedValue(null) } as never,
      { createCheckoutSession: mockCreateCheckoutSession } as never,
      {} as never,
      { getEffectiveFeeConfig: async () => ({ feeRate: 0.009, enabled: false, configId: "" }), calculateFeeAmount: () => 0 } as never,
    );
    return { prisma, service };
  }

  it('sets paymentStatus=waiting for advance online payment', async () => {
    const event = makeEvent({ paymentRequired: true, paymentTiming: 'prepay' });
    const { prisma, service } = makePrismaAndService(event);

    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      gender: '男性',
      paymentChoice: 'advance',
    });

    expect(prisma.reservation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: 'waiting' }),
      }),
    );
  });

  it('sets paymentStatus=not_required when paymentRequired is false', async () => {
    const event = makeEvent({ paymentRequired: false, paymentTiming: 'onsite', price: 0 });
    const { prisma, service } = makePrismaAndService(event);

    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      gender: '男性',
    });

    expect(prisma.reservation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: 'not_required' }),
      }),
    );
  });

  it('sets paymentStatus=unpaid for door payment when paymentRequired is true', async () => {
    const event = makeEvent({ paymentRequired: true, paymentTiming: 'both' });
    const { prisma, service } = makePrismaAndService(event);

    await service.createReservation('tenant-id', 'line-user', {
      eventId: 'event-id',
      name: '田中',
      gender: '男性',
      paymentChoice: 'door',
    });

    expect(prisma.reservation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: 'unpaid' }),
      }),
    );
  });
});
