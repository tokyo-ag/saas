import { PublicController } from './public.controller';

describe('PublicController', () => {
  const prisma = {
    tenant: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    event: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
    },
    blogPost: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    tenantReview: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const controller = new PublicController(
    prisma as never,
    {} as never,
    {
      expandForCollab: jest.fn().mockResolvedValue([]),
      buildForEvents: jest.fn().mockReturnValue(new Map()),
    } as never,
    {} as never,
    {} as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.event.findMany.mockResolvedValue([]);
    prisma.event.findFirst.mockResolvedValue(null);
    prisma.tenant.findFirst.mockResolvedValue(null);
    prisma.tenant.findMany.mockResolvedValue([]);
    prisma.blogPost.findMany.mockResolvedValue([]);
    prisma.tenantReview.findMany.mockResolvedValue([]);
  });

  it('finds an event by either its legacy category or any selected category', async () => {
    await controller.getEvents('basketball');

    expect(prisma.event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { category: 'basketball' },
            { categories: { has: 'basketball' } },
          ],
        }),
      }),
    );
  });

  it('only lists upcoming or currently running events in the staff view', async () => {
    prisma.tenant.findFirst.mockResolvedValue({
      id: 'tenant-1',
      name: '運営団体',
      lineDisplayName: null,
    });

    await controller.getStaffViewEvents('staff-token');

    expect(prisma.event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant-1',
          status: { not: 'draft' },
          OR: [
            { endAt: { gte: expect.any(Date) } },
            { endAt: null, heldAt: { gte: expect.any(Date) } },
          ],
        },
        orderBy: { heldAt: 'asc' },
      }),
    );
  });

  it('does not expose a past event through its direct staff-view URL', async () => {
    prisma.tenant.findFirst.mockResolvedValue({
      id: 'tenant-1',
      customProfileQuestions: [],
    });

    await expect(
      controller.getStaffViewEvent('staff-token', 'past-event'),
    ).rejects.toThrow('イベントが見つかりません');

    expect(prisma.event.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'past-event',
        tenantId: 'tenant-1',
        status: { not: 'draft' },
        OR: [
          { endAt: { gte: expect.any(Date) } },
          { endAt: null, heldAt: { gte: expect.any(Date) } },
        ],
      },
      include: { collabLink: { select: { collabGroupId: true } } },
    });
  });

  // ─── 公開条件の回帰テスト ────────────────────────────────────────────────────

  describe('公開条件: 下書き・非公開の除外', () => {
    it('getTenantByCode: イベント一覧は status=open のみ返す（draft/closed を含まない）', async () => {
      prisma.tenant.findFirst.mockResolvedValue({
        id: 'tenant-1',
        code: 'test001',
        name: 'テスト団体',
        lineDisplayName: null,
        description: null,
        reviewsSeoDescription: null,
        eventsSeoTitle: null,
        eventsSeoDescription: null,
        showEventsIntroText: false,
        liffId: null,
        liffEventView: null,
        linePictureUrl: null,
        lineColor: null,
        isActive: true,
        memberCount: 0,
        eventSocialProofSettings: null,
        _count: { members: 0, events: 0, liffAccesses: 0 },
        events: [],
        publicPages: [],
      });

      await controller.getTenantByCode('test001');

      const call = prisma.tenant.findFirst.mock.calls[0][0];
      const eventsWhere = call.include.events.where;

      // status は open のみ（draft も closed も除外）
      expect(eventsWhere.status).toBe('open');
      // draft が漏れないこと
      expect(eventsWhere.status).not.toEqual({ not: 'draft' });
    });

    it('listBlogPosts: 公開済み(published)のみ返す（draft を含まない）', async () => {
      prisma.tenant.findFirst.mockResolvedValue({
        id: 'tenant-1',
        code: 'test001',
        name: 'テスト団体',
      });

      await controller.listBlogPosts('test001');

      expect(prisma.blogPost.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'published',
          }),
        }),
      );
    });

    it('getStaffViewEvents: draft を除外する', async () => {
      prisma.tenant.findFirst.mockResolvedValue({
        id: 'tenant-1',
        name: '運営団体',
        lineDisplayName: null,
      });

      await controller.getStaffViewEvents('staff-token');

      expect(prisma.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: { not: 'draft' },
          }),
        }),
      );
    });

    it('getEventDetail: draft イベントは 404 になる（公開 API は draft を返さない）', async () => {
      // event.findFirst が null を返す = draft フィルタで除外されたケース
      prisma.event.findFirst.mockResolvedValue(null);

      await expect(controller.getEventDetail('draft-event-id')).rejects.toThrow(
        'Event not found',
      );

      expect(prisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'draft-event-id',
            status: { not: 'draft' },
          }),
        }),
      );
    });

    it('getEventDetail: open イベントは正常に返る', async () => {
      prisma.event.findFirst.mockResolvedValue({
        id: 'open-event-id',
        status: 'open',
        title: 'テストイベント',
        description: null,
        descriptionMale: null,
        descriptionFemale: null,
        heldAt: new Date('2030-01-01'),
        endAt: null,
        location: null,
        locationUrl: null,
        locationHint: null,
        price: null,
        priceMale: null,
        priceFemale: null,
        capacity: null,
        capacityMale: null,
        capacityFemale: null,
        imageUrl: null,
        iconUrl: null,
        category: null,
        categories: [],
        tags: [],
        tenantId: 'tenant-1',
        bellGenderRatioAuto: false,
        reserveActionStyle: null,
        reservations: [],
        tenant: {
          code: 'test001',
          name: 'テスト団体',
          lineDisplayName: null,
          linePictureUrl: null,
          iconUrl: null,
          liffId: null,
          eventSocialProofSettings: null,
          publicPages: [],
        },
      });

      const result = await controller.getEventDetail('open-event-id');
      expect(result).toMatchObject({ id: 'open-event-id', title: 'テストイベント' });

      expect(prisma.event.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: { not: 'draft' },
          }),
        }),
      );
    });
  });
});
