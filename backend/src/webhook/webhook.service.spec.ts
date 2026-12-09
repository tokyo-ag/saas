import { WebhookService } from './webhook.service';

describe('WebhookService follow event', () => {
  function makeTenant(overrides: Record<string, unknown> = {}) {
    return {
      id: 'tenant-1',
      name: '放課後ばすけ',
      code: '45801967',
      lineChannelAccessToken: 'token',
      ...overrides,
    };
  }

  const defaultEvent = {
    id: 'event-1',
    title: 'バスケ交流会',
    heldAt: new Date('2027-01-15T10:00:00Z'),
    endAt: null,
    location: '渋谷',
    locationUrl: null,
    price: 1000,
    priceMale: null,
    priceFemale: null,
    imageUrl: null,
  };

  function makePrisma(options: {
    tenant?: ReturnType<typeof makeTenant> | null;
    memberExists?: boolean;
    featuredEvents?: object[] | null;
  }) {
    const events = options.featuredEvents !== undefined
      ? (options.featuredEvents ?? [])
      : [defaultEvent];
    return {
      tenant: { findUnique: jest.fn().mockResolvedValue(options.tenant ?? makeTenant()) },
      member: {
        findFirst: jest.fn().mockResolvedValue(options.memberExists ? { id: 'm1' } : null),
        upsert: jest.fn().mockResolvedValue({ id: 'm1' }),
      },
      event: {
        findMany: jest.fn().mockResolvedValue(events),
      },
      processedWebhookEvent: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
  }

  it('新規フォロワーに友だち追加カードを送信する', async () => {
    const prisma = makePrisma({ memberExists: false });
    const lineMessaging = { sendFollowGreetingFlexCarousel: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never, undefined as any);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlexCarousel).toHaveBeenCalledTimes(1);
    expect(lineMessaging.sendFollowGreetingFlexCarousel).toHaveBeenCalledWith(
      'token',
      'U123',
      '放課後ばすけ',
      expect.arrayContaining([
        expect.objectContaining({ title: 'バスケ交流会', location: '渋谷', price: 1000 }),
      ]),
      undefined,
    );
  });

  it('既存メンバー（再フォロー・ブロック解除）でもカードを送信する', async () => {
    const prisma = makePrisma({ memberExists: true });
    const lineMessaging = { sendFollowGreetingFlexCarousel: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never, undefined as any);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlexCarousel).toHaveBeenCalledTimes(1);
  });

  it('FONE以外のテナントではカードを送信しない', async () => {
    const prisma = makePrisma({ tenant: makeTenant({ code: '99999999' }), memberExists: false });
    const lineMessaging = { sendFollowGreetingFlexCarousel: jest.fn() };
    const service = new WebhookService(prisma as never, lineMessaging as never, undefined as any);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlexCarousel).not.toHaveBeenCalled();
  });

  it('対象イベントがなければ送信しない', async () => {
    const prisma = makePrisma({ memberExists: false, featuredEvents: [] });
    const lineMessaging = { sendFollowGreetingFlexCarousel: jest.fn() };
    const service = new WebhookService(prisma as never, lineMessaging as never, undefined as any);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlexCarousel).not.toHaveBeenCalled();
  });

  it('同一webhookEventIdの重複受信をスキップする', async () => {
    // 1回目は成功、2回目はunique制約違反をシミュレート（=重複検知）
    const createMock = jest.fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));
    const prisma = makePrisma({ memberExists: false });
    prisma.processedWebhookEvent.create = createMock;
    const lineMessaging = { sendFollowGreetingFlexCarousel: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never, undefined as any);

    const event = { type: 'follow', source: { type: 'user', userId: 'U123' }, webhookEventId: 'evt-dup-1' };
    await service.handleWebhook('tenant-1', { events: [event] });
    await service.handleWebhook('tenant-1', { events: [event] });

    expect(lineMessaging.sendFollowGreetingFlexCarousel).toHaveBeenCalledTimes(1);
    expect(prisma.member.upsert).toHaveBeenCalledTimes(1);
  });

  it('replyTokenがある場合はカルーセルメソッドに渡される', async () => {
    const prisma = makePrisma({ memberExists: false });
    const lineMessaging = { sendFollowGreetingFlexCarousel: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never, undefined as any);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' }, replyToken: 'reply-tok-1' }],
    });

    expect(lineMessaging.sendFollowGreetingFlexCarousel).toHaveBeenCalledWith(
      'token',
      'U123',
      '放課後ばすけ',
      expect.any(Array),
      'reply-tok-1',
    );
  });

  it('カード送信失敗がメンバー登録に影響しない', async () => {
    const prisma = makePrisma({ memberExists: false });
    const lineMessaging = {
      sendFollowGreetingFlexCarousel: jest.fn().mockRejectedValue(new Error('LINE API error')),
    };
    const service = new WebhookService(prisma as never, lineMessaging as never, undefined as any);

    await expect(
      service.handleWebhook('tenant-1', {
        events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
      }),
    ).resolves.not.toThrow();

    expect(prisma.member.upsert).toHaveBeenCalled();
  });
});
