import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
  HttpException,
  Logger,
} from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Prisma, ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';
import { StripeService } from '../stripe/stripe.service';
import { AppFeeService } from '../app-fee/app-fee.service';
import { PLAN_LIMITS } from '../config/plan-limits';
import {
  EventSocialProofService,
  BELL_GENDER_RATIO_MIN_PARTICIPANTS,
  bellGenderRatioReservationBlocked,
  normalizeEventSocialProofSettings,
} from '../event-social-proof/event-social-proof.service';
export class CreateReservationDto {
  @IsString() eventId!: string;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() grade?: string;
  @IsOptional() @IsString() gender?: string;
  @IsOptional() @IsString() level?: string;
  @IsOptional() @IsString() @MaxLength(200) comment?: string;
  @IsOptional() customAnswers?: Record<string, string | string[]>;
  @IsOptional() @IsString() lineDisplayName?: string;
  @IsOptional() @IsString() linePictureUrl?: string;
  // 'both' paymentTiming 時にユーザーが選択した支払い方法
  @IsOptional() @IsString() paymentChoice?: 'advance' | 'door';
}

function hasCustomAnswer(value: string | string[] | undefined): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return !!value && value.trim().length > 0;
}

export class SubmitReviewDto {
  @IsString() @MaxLength(2000) content!: string;
}

export class SendMessageDto {
  @IsString() @MaxLength(10000) content!: string;
}

@Injectable()
export class LiffService {
  private readonly logger = new Logger(LiffService.name);

  constructor(
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
    private stripeService: StripeService,
    private eventSocialProofService: EventSocialProofService,
    private appFeeService: AppFeeService,
  ) {}

  private async resolveTenantId(codeOrId: string): Promise<string> {
    const tenant = await this.prisma.tenant.findFirst({
      where: {
        OR: [{ id: codeOrId }, { code: codeOrId }],
        deletedAt: null,
        bannedAt: null,
      },
      select: { id: true },
    });
    if (!tenant) throw new NotFoundException('テナントが見つかりません');
    return tenant.id;
  }

  async resolveTenantWithToken(codeOrId: string): Promise<{ id: string; lineChannelAccessToken: string | null }> {
    const tenant = await this.prisma.tenant.findFirst({
      where: {
        OR: [{ id: codeOrId }, { code: codeOrId }],
        deletedAt: null,
        bannedAt: null,
      },
      select: { id: true, lineChannelAccessToken: true },
    });
    if (!tenant) throw new NotFoundException('テナントが見つかりません');
    return tenant;
  }

  async recordAccess(tenantId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    await this.prisma.tenantLiffAccess.create({ data: { tenantId } });
    return { ok: true };
  }

  // テナント公開情報（認証不要）
  async getTenantInfo(tenantId: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: {
        OR: [{ id: tenantId }, { code: tenantId }],
        deletedAt: null,
        bannedAt: null,
      },
      include: {
        publicPages: { take: 1, select: { footerText: true, reserveSettings: true, contactSettings: true } },
      },
    });
    if (!tenant) throw new NotFoundException('テナントが見つかりません');
    const page = tenant.publicPages[0];
    const reserveSettings = this.parseReserveSettings(
      page?.reserveSettings as Record<string, unknown> | null | undefined,
      page?.footerText,
      page?.contactSettings as Record<string, unknown> | null | undefined,
    );
    return {
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      description: tenant.description,
      tags: tenant.tags,
      typeTags: tenant.typeTags,
      activityTags: tenant.activityTags,
      lineDisplayName: tenant.lineDisplayName,
      linePictureUrl: tenant.linePictureUrl,
      iconUrl: tenant.iconUrl,
      lineChannelId: tenant.lineChannelId,
      liffId: tenant.liffId,
      liffEventView: tenant.liffEventView,
      themeColor: tenant.themeColor,
      activityTickerEnabled: tenant.activityTickerEnabled,
      requireName: tenant.requireName,
      requireGrade: tenant.requireGrade,
      requireGender: tenant.requireGender,
      showLevel: tenant.showLevel,
      showComment: tenant.showComment,
      customProfileQuestions: tenant.customProfileQuestions,
      ...reserveSettings,
    };
  }

  private parseReserveSettings(
    reserveSettings?: Record<string, unknown> | null,
    footerText?: string | null,
    contactSettings?: Record<string, unknown> | null,
  ) {
    // 優先順位1: 専用カラム reserveSettings (Phase 2-B)
    if (reserveSettings && typeof reserveSettings === 'object') {
      const rs = reserveSettings;
      const reserveLineUrl =
        typeof rs.reserveLineUrl === 'string' && rs.reserveLineUrl.trim()
          ? rs.reserveLineUrl.trim()
          : null;
      const reserveActionStyle =
        typeof rs.reserveActionStyle === 'string' ? rs.reserveActionStyle : null;
      // Phase 2-C: contactSettings 専用カラム優先
      const contactUrl = this.parseContactUrl(contactSettings, footerText);
      return { reserveActionStyle, reserveLineUrl, contactUrl };
    }

    // 優先順位2: footerText JSON フォールバック（後方互換）
    try {
      const raw = JSON.parse(footerText ?? '{}') as unknown;
      const parsed: Record<string, unknown> =
        raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const reserveLineUrl =
        typeof parsed.reserveLineUrl === 'string' &&
        parsed.reserveLineUrl.trim()
          ? parsed.reserveLineUrl.trim()
          : typeof parsed.line === 'string' && parsed.line.trim()
            ? parsed.line.trim()
            : null;
      const contactUrl = this.parseContactUrl(contactSettings, footerText);
      return {
        reserveActionStyle:
          typeof parsed.reserveActionStyle === 'string'
            ? parsed.reserveActionStyle
            : null,
        reserveLineUrl,
        contactUrl,
      };
    } catch {
      return {
        reserveActionStyle: null,
        reserveLineUrl: null,
        contactUrl: null,
      };
    }
  }

  private parseContactUrl(
    contactSettings?: Record<string, unknown> | null,
    footerText?: string | null,
  ): string | null {
    // 優先順位1: 専用カラム contactSettings (Phase 2-C)
    if (contactSettings && typeof contactSettings === 'object') {
      const cs = contactSettings;
      if (typeof cs.contactUrl === 'string' && cs.contactUrl.trim()) return cs.contactUrl.trim();
    }
    // 優先順位2: footerText フォールバック
    try {
      const raw = JSON.parse(footerText ?? '{}') as unknown;
      const parsed: Record<string, unknown> =
        raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      return typeof parsed.contactUrl === 'string' && parsed.contactUrl.trim()
        ? parsed.contactUrl.trim()
        : typeof parsed.contact === 'string' && parsed.contact.trim()
          ? parsed.contact.trim()
          : null;
    } catch {
      return null;
    }
  }

  // イベント一覧（status=open のものだけ）
  async getEvents(tenantId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    const events = await this.prisma.event.findMany({
      where: {
        tenantId,
        status: 'open',
        heldAt: { gte: new Date() },
      },
      include: {
        reservations: {
          where: {
            status: { in: ['reserved', 'attended', 'waiting_payment'] },
          },
          select: {
            member: { select: { gender: true } },
          },
        },
      },
      orderBy: { heldAt: 'asc' },
    });

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { eventSocialProofSettings: true },
    });
    const socialProofInputs =
      await this.eventSocialProofService.expandForCollab(events);
    const socialProofByEvent = this.eventSocialProofService.buildForEvents(
      tenantId,
      tenant?.eventSocialProofSettings,
      socialProofInputs,
    );

    return events.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      descriptionMale: e.descriptionMale,
      descriptionFemale: e.descriptionFemale,
      heldAt: e.heldAt,
      endAt: this.publicEndAt(e.heldAt, e.endAt),
      location: e.location,
      locationHint: e.locationHint,
      capacity: e.capacity,
      status: e.status,
      price: e.price,
      priceMale: e.priceMale,
      priceFemale: e.priceFemale,
      paymentRequired: e.paymentRequired,
      reservedCount: e.reservations.length,
      socialProof: socialProofByEvent.get(e.id) ?? null,
      imageUrl: e.imageUrl,
      iconUrl: e.iconUrl,
      category: e.category,
      categories: e.categories,
      levelEnabled: e.levelEnabled,
    }));
  }

  // 同じ性別の実績が連続で固まって見えないよう、各性別グループ内の新しい順を保ったまま
  // グループ間で均等に散らして並べ替える（水増しはせず、実際にある件数分しか出さない）。
  private fairInterleaveByGender<T extends { gender: string | null }>(
    items: T[],
  ): T[] {
    const groups = new Map<string, T[]>();
    for (const item of items) {
      const key = item.gender ?? 'unknown';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    const positioned = Array.from(groups.values()).flatMap((group) =>
      group.map((item, i) => ({ item, pos: (i + 0.5) / group.length })),
    );
    positioned.sort((a, b) => a.pos - b.pos);
    return positioned.map((p) => p.item);
  }

  // 性別ごとに直近の実績を取得する。「最近N件」を全体から一括で取ると件数の多い
  // 性別に埋もれてしまうため、性別ごとに個別に直近分を取ってから後で均等に混ぜる
  // （実績を水増しするのではなく、既存の実績を性別に偏らず拾えるようにするだけ）。
  private async fetchRecentActivityByGender(
    tenantId: string,
    gender: string | null,
    take: number,
  ) {
    const genderFilter = { gender };
    const [reservations, newMembers] = await Promise.all([
      this.prisma.reservation.findMany({
        where: {
          tenantId,
          status: { in: ['reserved', 'attended'] },
          member: genderFilter,
        },
        orderBy: { reservedAt: 'desc' },
        take,
        select: {
          id: true,
          reservedAt: true,
          member: {
            select: {
              name: true,
              lineDisplayName: true,
              linePictureUrl: true,
              gender: true,
            },
          },
        },
      }),
      this.prisma.member.findMany({
        where: { tenantId, ...genderFilter },
        orderBy: { createdAt: 'desc' },
        take,
        select: {
          id: true,
          createdAt: true,
          name: true,
          lineDisplayName: true,
          linePictureUrl: true,
          gender: true,
        },
      }),
    ]);

    return [
      ...reservations.map((r) => ({
        id: `r-${r.id}`,
        type: 'reservation' as const,
        at: r.reservedAt,
        name: r.member.lineDisplayName ?? r.member.name ?? '参加者',
        pictureUrl: r.member.linePictureUrl,
        gender: r.member.gender,
      })),
      ...newMembers.map((m) => ({
        id: `l-${m.id}`,
        type: 'login' as const,
        at: m.createdAt,
        name: m.lineDisplayName ?? m.name ?? '参加者',
        pictureUrl: m.linePictureUrl,
        gender: m.gender,
      })),
    ];
  }

  // ヘッダー下に流す「最近のログイン・予約」テロップ用
  async getRecentActivity(tenantId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { activityTickerEnabled: true },
    });
    if (tenant?.activityTickerEnabled === false) return [];
    const PER_GENDER = 8;
    const [maleItems, femaleItems, unsetItems] = await Promise.all([
      this.fetchRecentActivityByGender(tenantId, '男性', PER_GENDER),
      this.fetchRecentActivityByGender(tenantId, '女性', PER_GENDER),
      this.fetchRecentActivityByGender(tenantId, null, PER_GENDER),
    ]);

    return this.fairInterleaveByGender([
      ...maleItems,
      ...femaleItems,
      ...unsetItems,
    ]).map(({ gender: _gender, ...rest }) => rest);
  }

  // イベント詳細1件
  async getEvent(tenantId: string, eventId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, tenantId },
    });
    if (!event) throw new NotFoundException('Event not found');

    const reservations = await this.prisma.reservation.findMany({
      where: {
        eventId,
        status: { in: ['reserved', 'attended', 'waiting_payment'] },
      },
      select: { member: { select: { gender: true } } },
    });
    const reservedCount = reservations.length;
    const reservedCountMale = reservations.filter(
      (r) => r.member.gender === '男性',
    ).length;
    const reservedCountFemale = reservations.filter(
      (r) => r.member.gender === '女性',
    ).length;

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { eventSocialProofSettings: true },
    });
    const socialProofInputs =
      await this.eventSocialProofService.expandForCollab([
        {
          id: event.id,
          bellGenderRatioAuto: event.bellGenderRatioAuto,
          category: event.category,
          categories: event.categories,
          reservations,
        },
      ]);
    const socialProofByEvent = this.eventSocialProofService.buildForEvents(
      tenantId,
      tenant?.eventSocialProofSettings,
      socialProofInputs,
    );

    return {
      ...event,
      endAt: this.publicEndAt(event.heldAt, event.endAt),
      reservedCount,
      reservedCountMale,
      reservedCountFemale,
      socialProof: socialProofByEvent.get(event.id) ?? null,
      genderCapacityRevealThreshold: normalizeEventSocialProofSettings(
        tenant?.eventSocialProofSettings,
      ).genderCapacityRevealThreshold,
    };
  }

  // 特定のイベントに紐づかない、団体全体への口コミ。予約・参加の有無を問わず、
  // LINE認証済みのメンバーなら誰でも投稿できる。
  async getMyTenantReview(tenantId: string, lineUserId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    const member = await this.findMember(tenantId, lineUserId);
    if (!member) return null;
    return this.prisma.tenantReview.findUnique({
      where: { tenantId_memberId: { tenantId, memberId: member.id } },
    });
  }

  // 公開済みの団体全体の口コミ一覧（公開サイトの口コミセクションと同じ内容）。
  async getPublishedTenantReviews(tenantId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    const reviews = await this.prisma.tenantReview.findMany({
      where: { tenantId, isPublished: true },
      include: {
        member: {
          select: { name: true, lineDisplayName: true, linePictureUrl: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    return reviews.map((review) => ({
      id: review.id,
      content: review.content,
      createdAt: review.createdAt,
      authorName:
        review.member.name ?? review.member.lineDisplayName ?? '参加者',
      authorIconUrl: review.member.linePictureUrl,
    }));
  }

  async submitTenantReview(
    tenantId: string,
    lineUserId: string,
    dto: SubmitReviewDto,
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    if (!lineUserId) {
      throw new UnauthorizedException('LIFF認証が必要です');
    }
    const content = dto.content.trim();
    if (content.length < 5 || content.length > 300) {
      throw new BadRequestException(
        '感想は5文字以上300文字以内で入力してください',
      );
    }

    // 予約・参加の有無を問わず投稿できる仕様のため、まだメンバー登録が無い
    // （プロフィール未入力・未予約）LINEユーザーの場合は、ここで最小限の
    // メンバーを作成する（エラーにしない）。
    let member = await this.findMember(tenantId, lineUserId);
    if (!member) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
      });
      const lineProfile = await this.lineMessaging
        .getLineProfile(tenant?.lineChannelAccessToken ?? '', lineUserId)
        .catch(() => null);
      member = await this.prisma.member.upsert({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
        create: {
          tenantId,
          lineUserId,
          ...(lineProfile?.displayName && {
            lineDisplayName: lineProfile.displayName,
          }),
          ...(lineProfile?.pictureUrl && {
            linePictureUrl: lineProfile.pictureUrl,
          }),
        },
        update: {},
      });
    }

    const existing = await this.prisma.tenantReview.findUnique({
      where: { tenantId_memberId: { tenantId, memberId: member.id } },
    });
    if (existing) {
      throw new ConflictException(
        'すでに感想を投稿済みです。投稿内容は変更できません。',
      );
    }

    try {
      return await this.prisma.tenantReview.create({
        data: {
          tenantId,
          memberId: member.id,
          content,
          isPublished: true,
        },
      });
    } catch (error) {
      // 画面の二重タップなどで同時送信されても、DBの一意制約を最後の砦にする。
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'すでに感想を投稿済みです。投稿内容は変更できません。',
        );
      }
      throw error;
    }
  }

  // 予約登録（重複チェック・先着定員判定・LINE通知込み）
  async createReservation(
    tenantId: string,
    lineUserId: string,
    dto: CreateReservationDto,
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    if (!lineUserId) {
      throw new UnauthorizedException('LIFF認証が必要です');
    }
    const event = await this.prisma.event.findFirst({
      where: { id: dto.eventId, tenantId },
    });
    if (!event) throw new NotFoundException('イベントが見つかりません');
    if (event.status !== 'open') {
      throw new BadRequestException('このイベントは現在予約できません');
    }
    const effectiveEndAt = event.endAt ?? event.heldAt;
    if (effectiveEndAt.getTime() < Date.now()) {
      throw new BadRequestException('このイベントの受付は終了しました');
    }

    // グローバルBAN チェック
    const globalBan = await this.prisma.bannedLineUser.findUnique({
      where: { lineUserId },
    });
    if (globalBan)
      throw new ForbiddenException('このアカウントは利用できません');

    // 本人はLINEユーザーIDだけで特定する。プロフィールの名前・性別等は
    // 変更可能な属性であり、Memberを作り直す判定には絶対に使用しない。
    let member = await this.findMember(tenantId, lineUserId);

    // フリープランの上限は新規メンバー作成時だけ適用する。既存メンバーが
    // プロフィール編集後に予約できなくなることはない。
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!member && tenant?.plan === 'free') {
      const memberCount = await this.prisma.member.count({
        where: { tenantId },
      });
      if (memberCount >= PLAN_LIMITS.free.members) {
        throw new ForbiddenException(
          `参加者数の上限（${PLAN_LIMITS.free.members}人）に達しました。スタンダードプランにアップグレードしてください。`,
        );
      }
    }

    const lineProfile = await this.lineMessaging.getLineProfile(
      tenant?.lineChannelAccessToken ?? '',
      lineUserId,
    );

    // DTO values (from LIFF SDK) take priority over Messaging API profile
    const resolvedDisplayName =
      dto.lineDisplayName ?? lineProfile?.displayName ?? null;
    const resolvedPictureUrl =
      dto.linePictureUrl ?? lineProfile?.pictureUrl ?? null;

    if (!member) {
      const requiresLevel = event.levelEnabled;
      // 団体ごとの設定で必須にしていない項目は、未入力でも予約できる。
      const missingFields: string[] = [];
      if (tenant?.requireName !== false && !dto.name)
        missingFields.push('お名前');
      if (tenant?.requireGrade !== false && !dto.grade)
        missingFields.push('年齢');
      if (tenant?.requireGender !== false && !dto.gender)
        missingFields.push('性別');
      if (requiresLevel && !dto.level) missingFields.push('レベル');
      if (missingFields.length > 0) {
        throw new BadRequestException(
          `初回予約時は${missingFields.join('・')}を入力してください`,
        );
      }
    }

    member = await this.prisma.member.upsert({
      where: { tenantId_lineUserId: { tenantId, lineUserId } },
      create: {
        tenantId,
        lineUserId,
        ...(dto.name && { name: dto.name }),
        ...(dto.grade && { grade: dto.grade }),
        ...(dto.gender && { gender: dto.gender }),
        ...(dto.level && { level: dto.level }),
        ...(dto.comment !== undefined && { comment: dto.comment }),
        ...(dto.customAnswers && { customAnswers: dto.customAnswers }),
        ...(resolvedDisplayName && { lineDisplayName: resolvedDisplayName }),
        ...(resolvedPictureUrl && { linePictureUrl: resolvedPictureUrl }),
      },
      update: {
        ...(dto.name && { name: dto.name }),
        ...(dto.grade && { grade: dto.grade }),
        // 既存の性別登録済みの場合、フロントエンド送信値で上書きしない（不正な価格操作防止）
        ...(dto.gender && !member?.gender && { gender: dto.gender }),
        ...(dto.level && { level: dto.level }),
        ...(dto.comment !== undefined && { comment: dto.comment }),
        ...(dto.customAnswers && { customAnswers: dto.customAnswers }),
        ...(resolvedDisplayName && { lineDisplayName: resolvedDisplayName }),
        ...(resolvedPictureUrl && { linePictureUrl: resolvedPictureUrl }),
      },
    });

    // テナントブロックチェック
    if (member.blockedAt)
      throw new ForbiddenException('この団体から利用制限されています');

    // 男女別料金設定イベントで性別未登録の場合は登録を促す
    if (event.priceMale != null && event.priceFemale != null && !member.gender) {
      throw new BadRequestException(
        '男女別料金の設定があります。先にプロフィールで性別を登録してください。',
      );
    }

    const basePrice =
      event.priceMale != null && event.priceFemale != null
        ? member.gender === '男性'
          ? event.priceMale
          : member.gender === '女性'
            ? event.priceFemale
            : Math.max(event.priceMale, event.priceFemale)
        : event.price;

    // 事前決済料金（男女別advancePrice → 男女別ドア料金 → 一律advancePrice の順で優先）
    const advPriceMale = (event as { advancePriceMale?: number | null }).advancePriceMale;
    const advPriceFemale = (event as { advancePriceFemale?: number | null }).advancePriceFemale;
    const advPriceMixed = (event as { advancePrice?: number | null }).advancePrice;
    // advancePriceMale/Female が未設定でも priceMale/Female が設定されていれば流用
    const effectiveAdvPriceMale = advPriceMale ?? (event.priceMale != null ? event.priceMale : null);
    const effectiveAdvPriceFemale = advPriceFemale ?? (event.priceFemale != null ? event.priceFemale : null);
    const advancePrice: number | null =
      effectiveAdvPriceMale != null && effectiveAdvPriceFemale != null
        ? member.gender === '男性'
          ? effectiveAdvPriceMale
          : member.gender === '女性'
            ? effectiveAdvPriceFemale
            : Math.max(effectiveAdvPriceMale, effectiveAdvPriceFemale)
        : advPriceMixed ?? null;

    if (event.paymentTiming === 'both' && !dto.paymentChoice) {
      throw new BadRequestException(
        '支払い方法を選択してください（事前決済または当日払い）',
      );
    }
    const resolvedPaymentChoice =
      event.paymentTiming === 'both'
        ? dto.paymentChoice!
        : event.paymentTiming === 'prepay'
          ? 'advance'
          : 'door';

    const usesAdvance = resolvedPaymentChoice === 'advance' && advancePrice != null;
    const effectivePrice = usesAdvance ? advancePrice : basePrice;

    // イベント単位で定員判定と保存を直列化し、空いた枠は予約操作の先着順で確定する。
    const slotReservation = await this.prisma
      .$transaction(
        async (tx) => {
          // イベント行をロックして、定員確認から予約作成までをイベント単位で直列化する。
          // pg_advisory_xact_lock() は戻り値がPostgreSQLのvoid型で、Prismaの
          // $queryRawが結果をデシリアライズできず全予約が失敗するため使用しない。
          await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`SELECT "id" FROM "events" WHERE "id" = ${dto.eventId} FOR UPDATE`,
          );

          const existing = await tx.reservation.findFirst({
            where: {
              memberId: member.id,
              eventId: dto.eventId,
              status: { not: 'cancelled' },
            },
          });
          // すでに有効な予約がある場合は、エラーで弾くのではなく、その予約を
          // そのまま返す（参加者には「すでに申し込まれています」として詳細を見せる）。
          if (existing && existing.status !== ReservationStatus.waitlisted) {
            return {
              reservation: existing,
              status: existing.status,
              alreadyReserved: true,
            };
          }

          const reservedCount = await tx.reservation.count({
            where: {
              eventId: dto.eventId,
              status: { in: ['reserved', 'attended', 'waiting_payment'] },
            },
          });
          const hasGenderCapacity =
            event.capacityMale !== null || event.capacityFemale !== null;
          let genderRatioBlocked = false;
          let isFull: boolean;
          if (
            event.bellGenderRatioAuto &&
            reservedCount + 1 >= BELL_GENDER_RATIO_MIN_PARTICIPANTS
          ) {
            if (member.gender !== '男性' && member.gender !== '女性') {
              throw new BadRequestException(
                '男女比調整のため、プロフィールで性別を設定してから予約してください。',
              );
            }
            const [maleCount, femaleCount] = await Promise.all([
              tx.reservation.count({
                where: {
                  eventId: dto.eventId,
                  status: { in: ['reserved', 'attended', 'waiting_payment'] },
                  member: { gender: '男性' },
                },
              }),
              tx.reservation.count({
                where: {
                  eventId: dto.eventId,
                  status: { in: ['reserved', 'attended', 'waiting_payment'] },
                  member: { gender: '女性' },
                },
              }),
            ]);
            genderRatioBlocked = bellGenderRatioReservationBlocked(
              maleCount,
              femaleCount,
              member.gender,
            );
            isFull = genderRatioBlocked;
          } else if (
            hasGenderCapacity &&
            (member.gender === '男性' || member.gender === '女性')
          ) {
            const genderCap =
              member.gender === '男性'
                ? event.capacityMale
                : event.capacityFemale;
            const genderReservedCount = await tx.reservation.count({
              where: {
                eventId: dto.eventId,
                status: { in: ['reserved', 'attended', 'waiting_payment'] },
                member: { gender: member.gender },
              },
            });
            isFull = genderCap !== null && genderReservedCount >= genderCap;
          } else if (hasGenderCapacity) {
            const totalCap =
              (event.capacityMale ?? 0) + (event.capacityFemale ?? 0);
            isFull = totalCap > 0 && reservedCount >= totalCap;
          } else {
            isFull = event.capacity !== null && reservedCount >= event.capacity;
          }

          if (isFull) {
            throw new BadRequestException(
              genderRatioBlocked
                ? '男女比調整のため、現在この性別の予約受付を一時停止しています。'
                : '現在は満席です。空きが出た後、先着順で予約できます。',
            );
          }

          // 'both'+'door' または 'onsite' は即時reserved; 事前決済選択時のみ waiting_payment
          const requiresOnlinePayment =
            event.paymentRequired && effectivePrice > 0 && resolvedPaymentChoice === 'advance';
          const status: ReservationStatus = event.bellApprovalRequired
            ? ReservationStatus.pending_approval
            : requiresOnlinePayment
              ? ReservationStatus.waiting_payment
              : ReservationStatus.reserved;
          if (status === ReservationStatus.waiting_payment) {
            const isConnectMode = tenant?.paymentMode === 'connect';
            if (isConnectMode && !tenant?.stripeAccountId) {
              throw new BadRequestException(
                'Stripe Connect未連携です。設定からConnect連携を完了してください。',
              );
            }
            if (!isConnectMode && !tenant?.stripeSecretKey) {
              throw new BadRequestException('Stripe payment is not configured');
            }
          }

          // pricing snapshot
          const paymentStatus: string =
            !event.paymentRequired || effectivePrice === 0
              ? 'not_required'
              : resolvedPaymentChoice === 'door'
                ? 'unpaid'
                : requiresOnlinePayment
                  ? 'waiting'
                  : 'unpaid';
          const pricingSnapshot = {
            paymentMethod: resolvedPaymentChoice === 'advance' ? 'advance' : 'door',
            regularPrice: basePrice,
            discountAmount: basePrice - effectivePrice,
            finalPrice: effectivePrice,
            doorCollectionAmount: resolvedPaymentChoice === 'door' ? effectivePrice : null,
            paymentStatus,
          };

          const reservation = existing
            ? await tx.reservation.update({
                where: { id: existing.id },
                data: {
                  status,
                  waitlistOrder: null,
                  reservedAt: new Date(),
                  stripePaymentIntentId: null,
                  paidAt: null,
                  ...pricingSnapshot,
                },
              })
            : await tx.reservation.create({
                data: {
                  tenantId,
                  eventId: dto.eventId,
                  memberId: member.id,
                  status,
                  waitlistOrder: null,
                  ...pricingSnapshot,
                },
              });

          return { reservation, status, alreadyReserved: false };
        },
        { timeout: 10000 },
      )
      .catch(async (error: unknown) => {
        // 同時に複数リクエストが届いた場合（二重タップ・二重表示等）、先に成立した
        // 予約をそのまま成功扱いで返す。エラーにしてしまうと片方の画面だけ失敗して見える。
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          const existing = await this.prisma.reservation.findFirst({
            where: {
              memberId: member.id,
              eventId: dto.eventId,
              status: { not: 'cancelled' },
            },
          });
          if (existing) {
            return {
              reservation: existing,
              status: existing.status,
              alreadyReserved: true,
            };
          }
          throw new ConflictException('このイベントはすでに予約済みです');
        }
        // 満席・入力不備など、意図して投げた例外はそのままユーザーに伝える。
        if (error instanceof HttpException) throw error;
        this.logger.error(
          `予約トランザクション失敗 eventId=${dto.eventId} memberId=${member.id}`,
          error instanceof Error ? error.stack : String(error),
        );
        // それ以外の想定外のエラー（ロック待ちタイムアウト等）は、原因不明のまま
        // 「Internal server error」を見せず、再試行を促す文言に変換する。
        throw new BadRequestException(
          '予約処理が混み合っています。少し時間をおいてもう一度お試しください。',
        );
      });
    const { reservation, status, alreadyReserved } = slotReservation;

    // すでに申し込み済みの場合は、決済セッションも通知も発生させず、
    // そのまま既存の予約内容を返す（参加者にはエラーではなく詳細を見せる）。
    if (alreadyReserved) {
      return {
        id: reservation.id,
        status,
        waitlistOrder: null,
        alreadyReserved: true,
      };
    }

    // Stripe 決済セッション作成
    let stripeCheckoutUrl: string | undefined;
    if (status === 'waiting_payment') {
      const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
      if (tenant?.paymentMode === 'connect' && tenant.stripeAccountId) {
        // ── Connect 経由 ──
        try {
          const account = await this.stripeService.getConnectAccount(
            tenant.stripeAccountId,
          );
          if (!account.charges_enabled || !account.payouts_enabled) {
            throw new BadRequestException(
              'Stripeアカウントの審査が完了していません。審査完了後に予約できます。',
            );
          }

          // Application Fee設定を取得
          const feeConfig = await this.appFeeService.getEffectiveFeeConfig(tenantId, 'event_advance');
          const applicationFeeAmount = feeConfig.enabled
            ? this.appFeeService.calculateFeeAmount(effectivePrice, feeConfig.feeRate)
            : undefined;

          // PayPay対応: PROプラン + Connect連携済み + スーパー管理者許可 + 団体希望
          // capabilityが未有効でもStripe側エラーになるだけなのでcard-onlyにフォールバック
          const wantPaypay =
            tenant?.plan === 'pro' &&
            (tenant as unknown as { paypayEnabled?: boolean; paypayWanted?: boolean }).paypayEnabled &&
            (tenant as unknown as { paypayEnabled?: boolean; paypayWanted?: boolean }).paypayWanted;

          const checkoutOpts = {
            eventTitle: event.title,
            price: effectivePrice,
            reservationId: reservation.id,
            tenantId,
            successUrl: `${frontendUrl}/liff/${tenantId}/profile`,
            cancelUrl: `${frontendUrl}/liff/${tenantId}/events/${event.id}/reserve`,
            applicationFeeAmount,
          };

          const stripeAccountId = tenant.stripeAccountId!;
          let session = wantPaypay
            ? await this.stripeService.createConnectCheckoutSession(stripeAccountId, {
                ...checkoutOpts,
                paymentMethodTypes: ['card', 'paypay'],
              }).catch(() =>
                this.stripeService.createConnectCheckoutSession(stripeAccountId, checkoutOpts),
              )
            : await this.stripeService.createConnectCheckoutSession(stripeAccountId, checkoutOpts);
          stripeCheckoutUrl = session.url ?? undefined;
          if (!stripeCheckoutUrl) {
            throw new BadRequestException('Stripe checkout URL is unavailable');
          }
          await this.prisma.reservation.update({
            where: { id: reservation.id },
            data: {
              stripeCheckoutSessionId: session.id,
              applicationFeeAmount: applicationFeeAmount ?? null,
              applicationFeeRate: feeConfig.enabled ? feeConfig.feeRate : null,
            },
          });
        } catch (err) {
          await this.prisma.reservation.update({
            where: { id: reservation.id },
            data: { status: ReservationStatus.cancelled },
          });
          if (err instanceof HttpException) throw err;
          throw new BadRequestException(
            '決済の準備に失敗しました。少し時間をおいてもう一度お試しください。',
          );
        }
      } else if (tenant?.stripeSecretKey) {
        // ── FONE 独自（既存のまま） ──
        try {
          const session = await this.stripeService.createCheckoutSession(
            tenant.stripeSecretKey,
            {
              eventTitle: event.title,
              price: effectivePrice,
              reservationId: reservation.id,
              tenantId,
              successUrl: `${frontendUrl}/liff/${tenantId}/profile`,
              cancelUrl: `${frontendUrl}/liff/${tenantId}/events/${event.id}/reserve`,
            },
          );
          stripeCheckoutUrl = session.url ?? undefined;
          if (!stripeCheckoutUrl) {
            throw new BadRequestException('Stripe checkout URL is unavailable');
          }
          await this.prisma.reservation.update({
            where: { id: reservation.id },
            data: { stripeCheckoutSessionId: session.id },
          });
        } catch (err) {
          await this.prisma.reservation.update({
            where: { id: reservation.id },
            data: { status: ReservationStatus.cancelled },
          });
          // Stripe側の通信エラー等、意図しない例外は生のまま見せず変換する。
          if (err instanceof HttpException) throw err;
          throw new BadRequestException(
            '決済の準備に失敗しました。少し時間をおいてもう一度お試しください。',
          );
        }
      }
    }

    // LINE通知
    if (event.notifyOnReserve && status === ReservationStatus.reserved) {
      const token = tenant?.lineChannelAccessToken ?? '';
      const isFone = tenant?.code === '45801967';
      const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
      const msgDetails = {
        endAt: event.endAt,
        locationUrl: event.locationUrl,
        priceMale: event.priceMale,
        priceFemale: event.priceFemale,
        descriptionMale: event.descriptionMale,
        descriptionFemale: event.descriptionFemale,
        maleDelayMinutes: event.maleDelayMinutes,
        gender: member.gender,
        imageUrl: event.imageUrl,
        liffEventUrl: `${frontendUrl}/e/${tenant?.code ?? tenantId}/${event.id}`,
      };
      this.logger.log(
        `LINE通知分岐 reservationId=${reservation.id} flexEnabled=${event.flexMessageEnabled} isFone=${isFone} imageUrl=${event.imageUrl ?? 'none'}`,
      );
      if (event.flexMessageEnabled && isFone) {
        try {
          await this.lineMessaging.sendReservationConfirmFlex(
            token,
            lineUserId,
            event.title,
            event.heldAt,
            event.location,
            event.price,
            msgDetails,
          );
        } catch (flexError) {
          // Flex送信失敗時はテキスト通知にフォールバック
          this.logger.warn(
            `Flex送信失敗 reservationId=${reservation.id}、テキスト通知にフォールバック: ${flexError instanceof Error ? flexError.message : String(flexError)}`,
          );
          try {
            await this.lineMessaging.sendReservationConfirm(
              token,
              lineUserId,
              event.title,
              event.heldAt,
              event.location,
              event.price,
              event.description,
              event.reservationMessageTemplate ??
                tenant?.reservationMessageTemplate,
              msgDetails,
            );
          } catch (textError) {
            this.logger.error(
              `予約完了通知失敗(Flex→テキスト両方失敗) reservationId=${reservation.id}`,
              textError instanceof Error ? textError.stack : String(textError),
            );
          }
        }
      } else {
        try {
          await this.lineMessaging.sendReservationConfirm(
            token,
            lineUserId,
            event.title,
            event.heldAt,
            event.location,
            event.price,
            event.description,
            event.reservationMessageTemplate ??
              tenant?.reservationMessageTemplate,
            msgDetails,
          );
        } catch (error) {
          // 予約はすでにDBへ確定済み。LINE通知の失敗で参加者に予約失敗と
          // 誤認させたり、再送による二重操作を誘発したりしない。
          this.logger.error(
            `予約完了通知失敗 reservationId=${reservation.id}`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    }

    return {
      id: reservation.id,
      status,
      waitlistOrder: null,
      stripeCheckoutUrl,
      alreadyReserved: false,
    };
  }

  // 自分の予約を確認（lineUserId で検索）
  async getMyReservation(
    tenantId: string,
    eventId: string,
    lineUserId: string,
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    const member = await this.findMember(tenantId, lineUserId);
    if (!member) return null;

    const reservation = await this.prisma.reservation.findFirst({
      where: {
        tenantId,
        eventId,
        memberId: member.id,
        status: {
          in: [
            'pending_approval',
            'reserved',
            'waitlisted',
            'waiting_payment',
            'attended',
          ],
        },
      },
      orderBy: { reservedAt: 'desc' },
    });
    return reservation;
  }

  // 予約直後の画面に、実際の予約時LINE通知と同じ文面を表示するためのプレビュー。
  async getReservationPreview(
    tenantId: string,
    eventId: string,
    lineUserId: string,
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    const [event, tenant, member] = await Promise.all([
      this.prisma.event.findFirst({ where: { id: eventId, tenantId } }),
      this.prisma.tenant.findUnique({ where: { id: tenantId } }),
      this.findMember(tenantId, lineUserId),
    ]);
    if (!event) throw new NotFoundException('イベントが見つかりません');

    const text = this.lineMessaging.composeReservationConfirmMessage(
      event.title,
      event.heldAt,
      event.location,
      event.price,
      event.description,
      event.reservationMessageTemplate ?? tenant?.reservationMessageTemplate,
      {
        endAt: event.endAt,
        locationUrl: event.locationUrl,
        priceMale: event.priceMale,
        priceFemale: event.priceFemale,
        descriptionMale: event.descriptionMale,
        descriptionFemale: event.descriptionFemale,
        maleDelayMinutes: event.maleDelayMinutes,
        gender: member?.gender,
      },
    );
    return { text };
  }

  // 自分の予約一覧（マイページ用）
  async getMyReservations(tenantId: string, lineUserId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    const member = await this.findMember(tenantId, lineUserId);
    if (!member) return [];

    const reservations = await this.prisma.reservation.findMany({
      where: {
        tenantId,
        memberId: member.id,
        status: { not: 'cancelled' },
      },
      include: { event: true },
      orderBy: { event: { heldAt: 'desc' } },
    });

    return reservations.map((r) => ({
      id: r.id,
      status: r.status,
      waitlistOrder: r.waitlistOrder,
      event: {
        id: r.event.id,
        title: r.event.title,
        heldAt: r.event.heldAt,
        endAt: this.publicEndAt(r.event.heldAt, r.event.endAt),
        location: r.event.location,
        locationHint: r.event.locationHint,
        price: r.event.price,
        priceMale: r.event.priceMale,
        priceFemale: r.event.priceFemale,
        description: r.event.description,
        descriptionMale: r.event.descriptionMale,
        descriptionFemale: r.event.descriptionFemale,
        category: r.event.category,
        categories: r.event.categories,
      },
    }));
  }

  private async ensureEventExists(tenantId: string, eventId: string) {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, tenantId },
      select: { id: true },
    });
    if (!event) throw new NotFoundException('Event not found');
  }

  private publicEndAt(heldAt: Date, endAt: Date | null) {
    if (!endAt || endAt <= heldAt) return null;
    return endAt;
  }

  private async findMember(tenantId: string, lineUserId: string) {
    return this.prisma.member.findUnique({
      where: { tenantId_lineUserId: { tenantId, lineUserId } },
    });
  }

  // ---- 繋がり / チャット ----

  async joinTenant(
    tenantId: string,
    lineUserId: string,
    lineDisplayName?: string,
    linePictureUrl?: string,
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    const member = await this.prisma.member.upsert({
      where: { tenantId_lineUserId: { tenantId, lineUserId } },
      create: {
        tenantId,
        lineUserId,
        lineDisplayName: lineDisplayName ?? null,
        linePictureUrl: linePictureUrl ?? null,
      },
      update: {
        ...(lineDisplayName && { lineDisplayName }),
        ...(linePictureUrl && { linePictureUrl }),
      },
    });
    return {
      id: member.id,
      name: member.name,
      grade: member.grade,
      gender: member.gender,
      level: member.level,
      comment: member.comment,
    };
  }

  async getProfile(tenantId: string, lineUserId: string) {
    tenantId = await this.resolveTenantId(tenantId);
    const member = await this.findMember(tenantId, lineUserId);
    if (!member) throw new NotFoundException('プロフィールが見つかりません');
    return {
      id: member.id,
      name: member.name,
      grade: member.grade,
      gender: member.gender,
      level: member.level,
      comment: member.comment,
      customAnswers: member.customAnswers,
    };
  }

  async updateProfile(
    tenantId: string,
    lineUserId: string,
    data: {
      name?: string;
      grade?: string;
      gender?: string;
      level?: string;
      comment?: string;
      customAnswers?: Record<string, string | string[]>;
    },
  ) {
    tenantId = await this.resolveTenantId(tenantId);

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { customProfileQuestions: true },
    });
    const questions =
      (tenant?.customProfileQuestions as
        | { id: string; label: string; required?: boolean }[]
        | null) ?? [];
    const missingQuestions = questions.filter(
      (q) => q.required && !hasCustomAnswer(data.customAnswers?.[q.id]),
    );
    if (missingQuestions.length > 0) {
      throw new BadRequestException(
        `${missingQuestions.map((q) => q.label).join('・')}を入力してください`,
      );
    }

    // 既存メンバーの性別登録済みチェック（性別は一度登録したら管理者のみ変更可）
    const existingMember = await this.prisma.member.findUnique({
      where: { tenantId_lineUserId: { tenantId, lineUserId } },
      select: { gender: true },
    });
    if (data.gender && existingMember?.gender && existingMember.gender !== data.gender) {
      throw new BadRequestException(
        '性別はご自身では変更できません。変更が必要な場合は団体管理者にお問い合わせください。',
      );
    }

    const updated = await this.prisma.member.upsert({
      where: { tenantId_lineUserId: { tenantId, lineUserId } },
      create: {
        tenantId,
        lineUserId,
        name: data.name || null,
        grade: data.grade || null,
        gender: data.gender || null,
        level: data.level || null,
        comment: data.comment || null,
        ...(data.customAnswers && { customAnswers: data.customAnswers }),
      },
      update: {
        ...(data.name !== undefined && { name: data.name || null }),
        ...(data.grade !== undefined && { grade: data.grade || null }),
        // 既存の性別が未登録の場合のみ設定可（登録済みは管理者のみ変更可）
        ...(data.gender !== undefined && !existingMember?.gender && { gender: data.gender || null }),
        ...(data.level !== undefined && { level: data.level || null }),
        ...(data.comment !== undefined && { comment: data.comment || null }),
        ...(data.customAnswers && { customAnswers: data.customAnswers }),
      },
    });
    return {
      id: updated.id,
      name: updated.name,
      grade: updated.grade,
      gender: updated.gender,
      level: updated.level,
      comment: updated.comment,
    };
  }

  async syncLineProfile(
    tenantId: string,
    lineUserId: string,
    data: { lineDisplayName?: string; linePictureUrl?: string },
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    const member = await this.prisma.member.findFirst({
      where: { tenantId, lineUserId },
    });
    if (!member) return;
    await this.prisma.member.update({
      where: { id: member.id },
      data: {
        ...(data.lineDisplayName && { lineDisplayName: data.lineDisplayName }),
        ...(data.linePictureUrl && { linePictureUrl: data.linePictureUrl }),
      },
    });
  }

  // キャンセル（空いた枠は次に予約操作した人が先着で取得する）
  async cancelReservation(
    tenantId: string,
    reservationId: string,
    lineUserId: string,
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, tenantId },
      include: { event: true, member: true },
    });
    if (!reservation) throw new NotFoundException('Reservation not found');

    if (reservation.member.lineUserId !== lineUserId) {
      throw new ForbiddenException('この予約をキャンセルする権限がありません');
    }

    const cancellable: ReservationStatus[] = [
      ReservationStatus.pending_approval,
      ReservationStatus.reserved,
      ReservationStatus.waitlisted,
      ReservationStatus.waiting_payment,
    ];
    if (!cancellable.includes(reservation.status)) {
      throw new BadRequestException('この予約はキャンセルできません');
    }

    await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.cancelled },
    });

    // 空いた枠は自動で繰り上げず、次の予約操作を先着で受け付ける。

    // 主催者へのキャンセル通知
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (tenant?.lineChannelAccessToken && tenant.organizerLineUserId) {
      await this.lineMessaging.sendCancelNotifyToOrganizer(
        tenant.lineChannelAccessToken,
        tenant.organizerLineUserId,
        reservation.member.name ?? '（名前未登録）',
        reservation.event.title,
      );
    }

    return { message: 'キャンセルしました' };
  }

  // サポートメッセージ（ユーザー↔COMIU）
  async getSupportMessages(lineUserId: string) {
    await this.prisma.supportMessage.updateMany({
      where: { lineUserId, fromUser: false, read: false },
      data: { read: true },
    });
    return this.prisma.supportMessage.findMany({
      where: { lineUserId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async sendSupportMessage(
    lineUserId: string,
    tenantId: string,
    content: string,
  ) {
    tenantId = await this.resolveTenantId(tenantId);
    return this.prisma.supportMessage.create({
      data: { lineUserId, tenantId, content, fromUser: true },
    });
  }
}
