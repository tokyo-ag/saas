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

  function makePrisma(options: {
    tenant?: ReturnType<typeof makeTenant> | null;
    memberExists?: boolean;
    featuredEvent?: object | null;
  }) {
    return {
      tenant: { findUnique: jest.fn().mockResolvedValue(options.tenant ?? makeTenant()) },
      member: {
        findFirst: jest.fn().mockResolvedValue(options.memberExists ? { id: 'm1' } : null),
        upsert: jest.fn().mockResolvedValue({ id: 'm1' }),
      },
      event: {
        findFirst: jest.fn().mockResolvedValue(
          options.featuredEvent !== undefined
            ? options.featuredEvent
            : {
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
              },
        ),
      },
    };
  }

  it('新規フォロワーに友だち追加カードを送信する', async () => {
    const prisma = makePrisma({ memberExists: false });
    const lineMessaging = { sendFollowGreetingFlex: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlex).toHaveBeenCalledTimes(1);
    expect(lineMessaging.sendFollowGreetingFlex).toHaveBeenCalledWith(
      'token', 'U123', '放課後ばすけ', 'バスケ交流会',
      expect.any(Date), '渋谷', 1000,
      expect.objectContaining({ liffEventUrl: expect.stringContaining('/e/45801967/event-1') }),
    );
  });

  it('既存メンバー（再フォロー・ブロック解除）でもカードを送信する', async () => {
    const prisma = makePrisma({ memberExists: true });
    const lineMessaging = { sendFollowGreetingFlex: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlex).toHaveBeenCalledTimes(1);
  });

  it('FONE以外のテナントではカードを送信しない', async () => {
    const prisma = makePrisma({ tenant: makeTenant({ code: '99999999' }), memberExists: false });
    const lineMessaging = { sendFollowGreetingFlex: jest.fn() };
    const service = new WebhookService(prisma as never, lineMessaging as never);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlex).not.toHaveBeenCalled();
  });

  it('対象イベントがなければ送信しない', async () => {
    const prisma = makePrisma({ memberExists: false, featuredEvent: null });
    const lineMessaging = { sendFollowGreetingFlex: jest.fn() };
    const service = new WebhookService(prisma as never, lineMessaging as never);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
    });

    expect(lineMessaging.sendFollowGreetingFlex).not.toHaveBeenCalled();
  });

  it('同一webhookEventIdの重複受信をスキップする', async () => {
    const prisma = makePrisma({ memberExists: false });
    const lineMessaging = { sendFollowGreetingFlex: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never);

    const event = { type: 'follow', source: { type: 'user', userId: 'U123' }, webhookEventId: 'evt-dup-1' };
    await service.handleWebhook('tenant-1', { events: [event] });
    await service.handleWebhook('tenant-1', { events: [event] });

    expect(lineMessaging.sendFollowGreetingFlex).toHaveBeenCalledTimes(1);
    expect(prisma.member.upsert).toHaveBeenCalledTimes(1);
  });

  it('replyTokenがある場合は詳細オブジェクトに渡される', async () => {
    const prisma = makePrisma({ memberExists: false });
    const lineMessaging = { sendFollowGreetingFlex: jest.fn().mockResolvedValue(undefined) };
    const service = new WebhookService(prisma as never, lineMessaging as never);

    await service.handleWebhook('tenant-1', {
      events: [{ type: 'follow', source: { type: 'user', userId: 'U123' }, replyToken: 'reply-tok-1' }],
    });

    expect(lineMessaging.sendFollowGreetingFlex).toHaveBeenCalledWith(
      'token', 'U123', '放課後ばすけ', 'バスケ交流会',
      expect.any(Date), '渋谷', 1000,
      expect.objectContaining({ replyToken: 'reply-tok-1' }),
    );
  });

  it('カード送信失敗がメンバー登録に影響しない', async () => {
    const prisma = makePrisma({ memberExists: false });
    const lineMessaging = {
      sendFollowGreetingFlex: jest.fn().mockRejectedValue(new Error('LINE API error')),
    };
    const service = new WebhookService(prisma as never, lineMessaging as never);

    await expect(
      service.handleWebhook('tenant-1', {
        events: [{ type: 'follow', source: { type: 'user', userId: 'U123' } }],
      }),
    ).resolves.not.toThrow();

    expect(prisma.member.upsert).toHaveBeenCalled();
  });
});
