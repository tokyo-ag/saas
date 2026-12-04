import { LineMessagingService } from './line-messaging.service';

describe('LineMessagingService event templates', () => {
  it('formats the date, gender prices, and optional map for reminders', async () => {
    const service = new LineMessagingService();
    const sendPushMessage = jest
      .spyOn(service, 'sendPushMessage')
      .mockResolvedValue(undefined);

    await service.sendRemind(
      'token',
      'U123',
      '新歓',
      new Date('2026-07-23T08:00:00.000Z'),
      '東京都豊島区西池袋3-31-5 パークハイムウエスト2F',
      '{date}\n参加費→{price}\n{location}',
      {
        endAt: new Date('2026-07-23T13:00:00.000Z'),
        locationUrl: 'https://maps.example.com/bell',
        price: 0,
        priceMale: 3000,
        priceFemale: 1000,
      },
    );

    expect(sendPushMessage).toHaveBeenCalledWith(
      'token',
      'U123',
      '7/23(木)17:00~22:00\n' +
        '参加費→男性🚹3,000円\n' +
        '女性🚺1,000円\n' +
        '東京都豊島区西池袋3-31-5 パークハイムウエスト2F\n' +
        'https://maps.example.com/bell',
    );
  });

  it('omits a duplicate template title when the description starts with it', async () => {
    const service = new LineMessagingService();
    const sendPushMessage = jest
      .spyOn(service, 'sendPushMessage')
      .mockResolvedValue(undefined);

    await service.sendReservationConfirm(
      'token',
      'U123',
      '初心者歓迎！',
      new Date('2026-07-23T08:00:00.000Z'),
      '池袋',
      1000,
      '初心者歓迎！\n\n楽しく開催します。',
      '【{title}】ご予約ありがとうございます！\n{description}',
    );

    expect(sendPushMessage).toHaveBeenCalledWith(
      'token',
      'U123',
      'ご予約ありがとうございます！\n初心者歓迎！\n\n楽しく開催します。',
    );
  });

  it('omits the map line when no location URL is configured', async () => {
    const service = new LineMessagingService();
    const sendPushMessage = jest
      .spyOn(service, 'sendPushMessage')
      .mockResolvedValue(undefined);

    await service.sendRemind(
      'token',
      'U123',
      '新歓',
      new Date('2026-07-23T08:00:00.000Z'),
      '池袋',
      '{location}',
    );

    expect(sendPushMessage).toHaveBeenCalledWith('token', 'U123', '池袋');
  });

  it('appends the event description when the reminder field is left empty', async () => {
    const service = new LineMessagingService();
    const sendPushMessage = jest
      .spyOn(service, 'sendPushMessage')
      .mockResolvedValue(undefined);

    await service.sendRemind(
      'token',
      'U123',
      '男女混合バスケ',
      new Date('2026-07-23T08:00:00.000Z'),
      '池袋',
      '【{title}】まもなく開催です！\n日時：{date}\n場所：{location}',
      {
        description: '初心者も経験者も歓迎です。',
        includeDescriptionByDefault: true,
      },
    );

    expect(sendPushMessage).toHaveBeenCalledWith(
      'token',
      'U123',
      '【男女混合バスケ】まもなく開催です！\n' +
        '日時：7/23(木)17:00\n' +
        '場所：池袋\n\n' +
        '初心者も経験者も歓迎です。',
    );
  });
});

describe('LineMessagingService.sendReservationConfirmFlex', () => {
  const mockPushMessage = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mock('@line/bot-sdk', () => ({
      messagingApi: {
        MessagingApiClient: jest.fn().mockImplementation(() => ({
          pushMessage: mockPushMessage,
        })),
      },
    }));
  });

  it('sends a Flex bubble via pushMessage', async () => {
    const service = new LineMessagingService();
    const pushMessage = jest
      .spyOn(service['getClient']('').constructor.prototype, 'pushMessage')
      .mockResolvedValue(undefined)
      .mockReset();

    // Use internal spy approach
    const clientSpy = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await service.sendReservationConfirmFlex(
      'token',
      'U123',
      'テスト交流会',
      new Date('2026-07-23T08:00:00.000Z'),
      '渋谷',
      1000,
      { liffEventUrl: 'https://comiu.app/liff/t1/events/e1' },
    );

    expect(clientSpy).toHaveBeenCalledTimes(1);
    const [payload] = clientSpy.mock.calls[0];
    expect(payload.to).toBe('U123');
    const msg = payload.messages[0];
    expect(msg.type).toBe('flex');
    expect(msg.altText).toContain('テスト交流会');
    expect(msg.contents.type).toBe('bubble');
    expect(msg.contents.header).toBeDefined();
  });

  it('includes hero block when imageUrl is provided', async () => {
    const service = new LineMessagingService();
    const clientSpy = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await service.sendReservationConfirmFlex(
      'token',
      'U123',
      'イベント',
      new Date('2026-07-23T08:00:00.000Z'),
      '渋谷',
      500,
      { imageUrl: 'https://example.com/img.jpg' },
    );

    const [{ messages }] = clientSpy.mock.calls[0];
    expect(messages[0].contents.hero).toMatchObject({
      type: 'image',
      url: 'https://example.com/img.jpg',
      size: 'full',
      aspectRatio: '20:13',
      aspectMode: 'cover',
    });
  });

  it('excludes hero block when imageUrl is not provided', async () => {
    const service = new LineMessagingService();
    const clientSpy = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await service.sendReservationConfirmFlex(
      'token',
      'U123',
      'イベント',
      new Date('2026-07-23T08:00:00.000Z'),
      '渋谷',
      500,
      {},
    );

    const [{ messages }] = clientSpy.mock.calls[0];
    expect(messages[0].contents.hero).toBeUndefined();
  });

  it('includes event detail button when liffEventUrl is provided', async () => {
    const service = new LineMessagingService();
    const clientSpy = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await service.sendReservationConfirmFlex(
      'token',
      'U123',
      'イベント',
      new Date('2026-07-23T08:00:00.000Z'),
      '渋谷',
      undefined,
      { liffEventUrl: 'https://comiu.app/liff/t/events/e' },
    );

    const [{ messages }] = clientSpy.mock.calls[0];
    const footerContents = messages[0].contents.footer?.contents ?? [];
    const detailButton = footerContents.find(
      (c: { action?: { uri?: string } }) => c.action?.uri === 'https://comiu.app/liff/t/events/e',
    );
    expect(detailButton).toBeDefined();
  });

  it('does not include payment button', async () => {
    const service = new LineMessagingService();
    const clientSpy = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await service.sendReservationConfirmFlex(
      'token',
      'U123',
      'イベント',
      new Date('2026-07-23T08:00:00.000Z'),
      '渋谷',
      1000,
      { liffEventUrl: 'https://comiu.app/liff/t/events/e' },
    );

    const [{ messages }] = clientSpy.mock.calls[0];
    const msgStr = JSON.stringify(messages[0]);
    expect(msgStr).not.toContain('paymentUrl');
    expect(msgStr).not.toContain('決済');
  });

  it('skips sending when accessToken is empty', async () => {
    const service = new LineMessagingService();
    const getClientSpy = jest.spyOn(service as never, 'getClient');

    await service.sendReservationConfirmFlex(
      '',
      'U123',
      'イベント',
      new Date(),
      '渋谷',
    );

    expect(getClientSpy).not.toHaveBeenCalled();
  });

  it('throws when LINE API fails so caller can catch', async () => {
    const service = new LineMessagingService();
    const clientSpy = jest.fn().mockRejectedValue(new Error('LINE API error'));
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await expect(
      service.sendReservationConfirmFlex(
        'token',
        'U123',
        'イベント',
        new Date('2026-07-23T08:00:00.000Z'),
        '渋谷',
      ),
    ).rejects.toThrow('LINE API error');
  });
});

describe('LineMessagingService.sendFollowGreetingFlex', () => {
  it('Flex bubble を pushMessage で送信する', async () => {
    const service = new LineMessagingService();
    const clientSpy = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await service.sendFollowGreetingFlex(
      'token', 'U123', '放課後ばすけ', 'バスケ交流会',
      new Date('2026-07-23T08:00:00.000Z'), '渋谷', 1000,
      { liffEventUrl: 'https://comiu.link/e/45801967/event-1' },
    );

    expect(clientSpy).toHaveBeenCalledTimes(1);
    const [payload] = clientSpy.mock.calls[0];
    expect(payload.to).toBe('U123');
    const msg = payload.messages[0];
    expect(msg.type).toBe('flex');
    expect(msg.altText).toContain('放課後ばすけ');
    expect(msg.contents.type).toBe('bubble');
    expect(msg.contents.header).toBeDefined();
    const headerText = JSON.stringify(msg.contents.header);
    expect(headerText).toContain('放課後ばすけ');
  });

  it('決済URLを含まない', async () => {
    const service = new LineMessagingService();
    const clientSpy = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(service as never, 'getClient').mockReturnValue({ pushMessage: clientSpy } as never);

    await service.sendFollowGreetingFlex(
      'token', 'U123', 'テスト団体', 'イベント',
      new Date(), '渋谷', 1000,
      { liffEventUrl: 'https://comiu.link/e/x/y' },
    );

    const [{ messages }] = clientSpy.mock.calls[0];
    const msgStr = JSON.stringify(messages[0]);
    expect(msgStr).not.toContain('paymentUrl');
    expect(msgStr).not.toContain('決済');
  });

  it('replyTokenがある場合はreplyMessageを使用する', async () => {
    const service = new LineMessagingService();
    const replyMessageSpy = jest.fn().mockResolvedValue(undefined);
    const pushMessageSpy = jest.fn();
    jest.spyOn(service as never, 'getClient').mockReturnValue({
      replyMessage: replyMessageSpy,
      pushMessage: pushMessageSpy,
    } as never);

    await service.sendFollowGreetingFlex(
      'token', 'U123', '放課後ばすけ', 'バスケ交流会',
      new Date('2026-07-23T08:00:00.000Z'), '渋谷', 1000,
      { liffEventUrl: 'https://comiu.link/e/45801967/event-1', replyToken: 'reply-tok-abc' },
    );

    expect(replyMessageSpy).toHaveBeenCalledTimes(1);
    expect(pushMessageSpy).not.toHaveBeenCalled();
    const [payload] = replyMessageSpy.mock.calls[0];
    expect(payload.replyToken).toBe('reply-tok-abc');
    expect(payload.messages[0].type).toBe('flex');
  });
});

describe('LineMessagingService toAbsoluteImageUrl', () => {
  it('相対パスを絶対URLに変換する', () => {
    const service = new LineMessagingService();
    const result = (service as unknown as Record<string, (v: unknown) => unknown>)['toAbsoluteImageUrl']('/uploads/abc.jpg');
    expect(result).toBe('https://comiu.up.railway.app/uploads/abc.jpg');
  });

  it('https://で始まるURLはそのまま返す', () => {
    const service = new LineMessagingService();
    const result = (service as unknown as Record<string, (v: unknown) => unknown>)['toAbsoluteImageUrl']('https://example.com/img.jpg');
    expect(result).toBe('https://example.com/img.jpg');
  });

  it('nullはnullを返す', () => {
    const service = new LineMessagingService();
    const result = (service as unknown as Record<string, (v: unknown) => unknown>)['toAbsoluteImageUrl'](null);
    expect(result).toBeNull();
  });
});
