import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { PLAN_LIMITS } from '../config/plan-limits';

const PORTAL_CATEGORY_TAGS = [
  '交流会',
  'バドミントン',
  'バスケ',
  'フットサル',
  'バレー',
];

function normalizePortalCategoryTags(tags?: string[] | null) {
  if (!tags) return [];
  const firstCategory = tags.find((tag) => PORTAL_CATEGORY_TAGS.includes(tag));
  return tags.filter(
    (tag) => !PORTAL_CATEGORY_TAGS.includes(tag) || tag === firstCategory,
  );
}

function normalizeEventCategories(
  category?: string | null,
  categories?: string[] | null,
) {
  const values = categories == null ? [category] : [category, ...categories];
  return Array.from(
    new Set(
      values
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  );
}

@Injectable()
export class EventsService {
  constructor(
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
  ) {}

  private assertEventEditable(event: { collabReadOnly?: boolean }) {
    if (event.collabReadOnly) {
      throw new ForbiddenException(
        'コラボ先から共有されたイベントは閲覧専用です',
      );
    }
  }

  async findAll(tenantId: string) {
    const events = await this.prisma.event.findMany({
      where: { tenantId },
      include: {
        reservations: {
          where: {
            status: { in: ['reserved', 'attended', 'waiting_payment'] },
          },
          select: { id: true, status: true },
        },
      },
      orderBy: { heldAt: 'desc' },
    });

    return events.map((e) => ({
      ...e,
      reservedCount: e.reservations.filter((r) =>
        ['reserved', 'attended', 'waiting_payment'].includes(r.status),
      ).length,
      waitlistedCount: 0,
      reservations: undefined,
    }));
  }

  async findAllWithCounts(tenantId: string) {
    const events = await this.prisma.event.findMany({
      where: { tenantId },
      include: {
        _count: {
          select: {
            reservations: true,
          },
        },
        reservations: {
          where: { status: { notIn: ['cancelled'] } },
          select: { status: true },
        },
      },
      orderBy: { heldAt: 'desc' },
    });

    return events.map((e) => {
      const reserved = e.reservations.filter((r) =>
        ['reserved', 'attended', 'waiting_payment'].includes(r.status),
      ).length;
      const waitlisted = e.reservations.filter(
        (r) => r.status === 'waitlisted',
      ).length;
      return {
        id: e.id,
        tenantId: e.tenantId,
        title: e.title,
        description: e.description,
        heldAt: e.heldAt,
        endAt: e.endAt,
        location: e.location,
        capacity: e.capacity,
        status: e.status,
        price: e.price,
        paymentRequired: e.paymentRequired,
        notifyOnReserve: e.notifyOnReserve,
        flexMessageEnabled: e.flexMessageEnabled,
        followFlexEnabled: e.followFlexEnabled,
        remindEnabled: e.remindEnabled,
        remindAt: e.remindAt,
        remindedAt: e.remindedAt,
        imageUrl: e.imageUrl,
        iconUrl: e.iconUrl,
        collabReadOnly: e.collabReadOnly,
        category: e.category,
        categories: e.categories,
        tags: e.tags,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
        reservedCount: reserved,
        waitlistedCount: waitlisted,
      };
    });
  }

  async findOne(tenantId: string, id: string) {
    const event = await this.prisma.event.findFirst({
      where: { id, tenantId },
    });
    if (!event) throw new NotFoundException('Event not found');
    const reserved = await this.prisma.reservation.count({
      where: {
        eventId: id,
        status: { in: ['reserved', 'attended', 'waiting_payment'] },
      },
    });
    const waitlisted = await this.prisma.reservation.count({
      where: { eventId: id, status: 'waitlisted' },
    });
    const collabLink = await this.prisma.collabEventLink.findUnique({
      where: { eventId: id },
      include: { collabGroup: true },
    });
    return {
      ...event,
      reservedCount: reserved,
      waitlistedCount: waitlisted,
      collab: collabLink
        ? {
            groupId: collabLink.collabGroupId,
            viewToken: collabLink.collabGroup.viewToken,
            label: collabLink.collabGroup.label,
            active: collabLink.collabGroup.active,
          }
        : null,
    };
  }

  // 合同開催（他テナントとのコラボ）を申請する。申請元からCOMIUへの相談履歴と、
  // 選択された各団体への受信メッセージを同時に作成する。
  async requestCollab(
    tenantId: string,
    eventId: string,
    targetTenantIds: string[],
  ) {
    const uniqueTargetTenantIds = Array.from(
      new Set(
        (targetTenantIds ?? [])
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    );
    if (uniqueTargetTenantIds.length === 0) {
      throw new BadRequestException('コラボしたい団体を選択してください');
    }
    if (uniqueTargetTenantIds.length > 4) {
      throw new BadRequestException('コラボしたい団体は4団体まで選択できます');
    }
    if (uniqueTargetTenantIds.includes(tenantId)) {
      throw new BadRequestException('自分の団体は選択できません');
    }

    const event = await this.findOne(tenantId, eventId);
    this.assertEventEditable(event);
    const [sourceTenant, targetTenants] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true, code: true },
      }),
      this.prisma.tenant.findMany({
        where: {
          id: { in: uniqueTargetTenantIds },
          deletedAt: null,
          bannedAt: null,
        },
        select: { id: true, name: true, code: true },
      }),
    ]);
    if (!sourceTenant) {
      throw new NotFoundException('申請元の団体が見つかりません');
    }
    if (targetTenants.length !== uniqueTargetTenantIds.length) {
      throw new NotFoundException('指定された団体の一部が見つかりません');
    }

    const targetTenantById = new Map(
      targetTenants.map((tenant) => [tenant.id, tenant]),
    );
    const targetTenantLines = uniqueTargetTenantIds.map((id, index) => {
      const tenant = targetTenantById.get(id)!;
      return `${index + 1}. ${tenant.name}（コード: ${tenant.code ?? '未設定'}）`;
    });
    const heldAt = new Date(event.heldAt).toLocaleString('ja-JP', {
      timeZone: 'Asia/Tokyo',
    });
    const sourceTenantName = sourceTenant.name;
    const sourceContent = [
      '【コラボイベント申請】',
      `イベント名: ${event.title}`,
      `開催日: ${heldAt}`,
      `イベントID: ${event.id}`,
      `相手団体:\n${targetTenantLines.join('\n')}`,
      '他団体との合同開催として、参加者名簿を統合した運営用ページの発行を希望します。',
    ].join('\n');

    const targetContent = [
      '【コラボ申請（承認待ち）】',
      `申請元団体: ${sourceTenantName}`,
      `申請元団体ID: ${tenantId}`,
      `イベント名: ${event.title}`,
      `イベントID: ${event.id}`,
      `開催日: ${heldAt}`,
      'この時点では合同開催は確定していません。',
      '承認・辞退や確認事項は、このチャットへ返信してください。',
    ].join('\n');

    const createMessages = [
      this.prisma.supportMessage.create({
        data: {
          tenantId,
          lineUserId: `tenant:${tenantId}`,
          content: sourceContent,
          fromUser: true,
        },
      }),
      ...uniqueTargetTenantIds.map((targetTenantId) =>
        this.prisma.supportMessage.create({
          data: {
            tenantId: targetTenantId,
            lineUserId: `tenant:${targetTenantId}`,
            content: targetContent,
            fromUser: false,
          },
        }),
      ),
    ];
    const [sourceMessage] = await this.prisma.$transaction(createMessages);
    return sourceMessage;
  }

  private generateRosterShareToken(): string {
    return randomBytes(24).toString('base64url');
  }

  async create(tenantId: string, dto: CreateEventDto) {
    const { heldAt, endAt, remindAt } = this.validateEventDates(dto);
    const categories = normalizeEventCategories(dto.category, dto.categories);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (
      dto.bellApprovalRequired &&
      (dto.paymentTiming ?? 'onsite') !== 'onsite'
    ) {
      throw new BadRequestException(
        'BELL承認制は当日払いのイベントでのみ利用できます。',
      );
    }
    if (tenant?.plan === 'free') {
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const count = await this.prisma.event.count({
        where: { tenantId, createdAt: { gte: monthStart } },
      });
      if (count >= PLAN_LIMITS.free.eventsPerMonth) {
        throw new ForbiddenException(
          `今月のイベント作成上限（${PLAN_LIMITS.free.eventsPerMonth}件）に達しました。スタンダードプランにアップグレードしてください。`,
        );
      }
      if (dto.remindEnabled) {
        throw new ForbiddenException(
          'リマインド機能はスタンダードプランでご利用いただけます。',
        );
      }
    }
    const rosterShareEnabled =
      (tenant?.code === '11221185' && dto.bellApprovalRequired) ||
      (dto.rosterShareEnabled ?? false);
    return this.prisma.event.create({
      data: {
        tenantId,
        title: dto.title,
        description: dto.description,
        descriptionMale: dto.descriptionMale ?? null,
        descriptionFemale: dto.descriptionFemale ?? null,
        heldAt,
        maleDelayMinutes: dto.maleDelayMinutes ?? null,
        endAt,
        location: dto.location,
        locationUrl: dto.locationUrl ?? null,
        locationHint: dto.locationHint || null,
        capacity: dto.capacity ?? null,
        capacityMale: dto.capacityMale ?? null,
        capacityFemale: dto.capacityFemale ?? null,
        bellGenderRatioAuto:
          tenant?.code === '11221185' && (dto.bellGenderRatioAuto ?? false),
        bellApprovalRequired:
          tenant?.code === '11221185' && (dto.bellApprovalRequired ?? false),
        status: dto.status,
        price: dto.price,
        priceMale: dto.priceMale ?? null,
        priceFemale: dto.priceFemale ?? null,
        advancePrice: dto.advancePrice ?? null,
        advancePriceMale: dto.advancePriceMale ?? null,
        advancePriceFemale: dto.advancePriceFemale ?? null,
        advanceDiscountEnabled: dto.advanceDiscountEnabled ?? false,
        paymentRequired: dto.paymentTiming === 'prepay' || dto.paymentTiming === 'both',
        paymentTiming: dto.paymentTiming ?? 'onsite',
        paymentNotifyEnabled: dto.paymentNotifyEnabled ?? false,
        paymentNotifyTemplate: dto.paymentNotifyTemplate ?? null,
        notifyOnReserve: dto.notifyOnReserve,
        flexMessageEnabled: dto.flexMessageEnabled ?? false,
        followFlexEnabled: dto.followFlexEnabled ?? false,
        reservationMessageTemplate: dto.reservationMessageTemplate || null,
        remindEnabled: dto.remindEnabled,
        remindAt,
        reminderMessageTemplate: dto.reminderMessageTemplate || null,
        imageUrl: dto.imageUrl ?? null,
        iconUrl: dto.iconUrl ?? null,
        category: categories[0] ?? null,
        categories,
        tags: normalizePortalCategoryTags(dto.tags),
        levelEnabled: dto.levelEnabled ?? false,
        rosterShareEnabled,
        rosterShareToken: rosterShareEnabled
          ? this.generateRosterShareToken()
          : null,
        rosterGenderSort: dto.rosterGenderSort ?? false,
        reserveActionStyle: dto.reserveActionStyle || null,
      },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateEventDto) {
    const current = await this.findOne(tenantId, id);
    if (current.collabReadOnly) {
      const PAYMENT_ONLY_FIELDS = [
        'price', 'priceMale', 'priceFemale', 'paymentRequired', 'paymentTiming',
        'advancePrice', 'advancePriceMale', 'advancePriceFemale',
        'advanceDiscountEnabled', 'paymentNotifyEnabled', 'paymentNotifyTemplate',
      ];
      const dtoKeys = (Object.keys(dto) as (keyof typeof dto)[]).filter(
        (k) => dto[k] !== undefined,
      );
      const forbidden = dtoKeys.filter((k) => !PAYMENT_ONLY_FIELDS.includes(k));
      if (forbidden.length > 0) {
        throw new ForbiddenException('コラボ先から共有されたイベントは閲覧専用です');
      }
    } else {
      this.assertEventEditable(current);
    }
    const bellModeTenant =
      dto.bellGenderRatioAuto !== undefined ||
      dto.bellApprovalRequired !== undefined
        ? await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { code: true },
          })
        : null;
    const effectivePaymentTiming =
      dto.paymentTiming ?? current.paymentTiming ?? 'onsite';
    const effectiveApprovalRequired =
      dto.bellApprovalRequired ?? current.bellApprovalRequired;
    // collabReadOnlyイベントではbellApprovalRequiredを変更できないため、
    // 決済タイミングのみ変更する場合はBELL承認制チェックをスキップする
    if (!current.collabReadOnly && effectiveApprovalRequired && effectivePaymentTiming !== 'onsite') {
      throw new BadRequestException(
        'BELL承認制は当日払いのイベントでのみ利用できます。',
      );
    }
    const categories =
      dto.category !== undefined || dto.categories !== undefined
        ? normalizeEventCategories(dto.category, dto.categories)
        : null;
    const { heldAt, endAt, remindAt } = this.validateEventDates(dto, {
      heldAt: current.heldAt,
      endAt: current.endAt,
      remindAt: current.remindAt,
    });
    if (dto.remindEnabled) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
      });
      if (tenant?.plan === 'free') {
        throw new ForbiddenException(
          'リマインド機能はスタンダードプランでご利用いただけます。',
        );
      }
    }
    const approvalWillEnableShare =
      bellModeTenant?.code === '11221185' && dto.bellApprovalRequired === true;
    const rosterShareToken =
      (dto.rosterShareEnabled || approvalWillEnableShare) &&
      !current.rosterShareToken
        ? this.generateRosterShareToken()
        : undefined;
    const wasReminderActive = current.remindEnabled;
    const willReminderBeActive = dto.remindEnabled ?? current.remindEnabled;
    const remindAtChanged =
      (remindAt?.getTime() ?? null) !== (current.remindAt?.getTime() ?? null);
    const shouldResetReminder =
      willReminderBeActive && (remindAtChanged || !wasReminderActive);
    const reminderSyncData = {
      ...(dto.notifyOnReserve !== undefined && {
        notifyOnReserve: dto.notifyOnReserve,
      }),
      ...(dto.reservationMessageTemplate !== undefined && {
        reservationMessageTemplate: dto.reservationMessageTemplate || null,
      }),
      ...(dto.remindEnabled !== undefined && {
        remindEnabled: dto.remindEnabled,
      }),
      ...(dto.remindAt !== undefined && { remindAt }),
      ...(shouldResetReminder && { remindedAt: null }),
      ...(dto.reminderMessageTemplate !== undefined && {
        reminderMessageTemplate: dto.reminderMessageTemplate || null,
      }),
    };
    const updateEvent = this.prisma.event.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.descriptionMale !== undefined && {
          descriptionMale: dto.descriptionMale ?? null,
        }),
        ...(dto.descriptionFemale !== undefined && {
          descriptionFemale: dto.descriptionFemale ?? null,
        }),
        ...(dto.heldAt !== undefined && { heldAt }),
        ...(dto.maleDelayMinutes !== undefined && {
          maleDelayMinutes: dto.maleDelayMinutes ?? null,
        }),
        ...(dto.endAt !== undefined && { endAt }),
        ...(dto.location !== undefined && { location: dto.location }),
        ...(dto.capacity !== undefined && { capacity: dto.capacity ?? null }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.price !== undefined && { price: dto.price }),
        ...(dto.paymentRequired !== undefined && {
          paymentRequired: dto.paymentRequired,
        }),
        ...(dto.locationUrl !== undefined && {
          locationUrl: dto.locationUrl ?? null,
        }),
        ...(dto.locationHint !== undefined && {
          locationHint: dto.locationHint || null,
        }),
        ...(dto.capacityMale !== undefined && {
          capacityMale: dto.capacityMale ?? null,
        }),
        ...(dto.capacityFemale !== undefined && {
          capacityFemale: dto.capacityFemale ?? null,
        }),
        ...(dto.bellGenderRatioAuto !== undefined && {
          bellGenderRatioAuto:
            bellModeTenant?.code === '11221185' && dto.bellGenderRatioAuto,
        }),
        ...(dto.bellApprovalRequired !== undefined && {
          bellApprovalRequired:
            bellModeTenant?.code === '11221185' && dto.bellApprovalRequired,
        }),
        ...(dto.priceMale !== undefined && {
          priceMale: dto.priceMale ?? null,
        }),
        ...(dto.priceFemale !== undefined && {
          priceFemale: dto.priceFemale ?? null,
        }),
        ...(dto.advancePrice !== undefined && {
          advancePrice: dto.advancePrice ?? null,
        }),
        ...(dto.advancePriceMale !== undefined && {
          advancePriceMale: dto.advancePriceMale ?? null,
        }),
        ...(dto.advancePriceFemale !== undefined && {
          advancePriceFemale: dto.advancePriceFemale ?? null,
        }),
        ...(dto.advanceDiscountEnabled !== undefined && {
          advanceDiscountEnabled: dto.advanceDiscountEnabled,
        }),
        ...(dto.paymentTiming !== undefined && {
          paymentTiming: dto.paymentTiming,
          paymentRequired: dto.paymentTiming === 'prepay' || dto.paymentTiming === 'both',
        }),
        ...(dto.paymentNotifyEnabled !== undefined && {
          paymentNotifyEnabled: dto.paymentNotifyEnabled,
        }),
        ...(dto.paymentNotifyTemplate !== undefined && {
          paymentNotifyTemplate: dto.paymentNotifyTemplate ?? null,
        }),
        ...(dto.notifyOnReserve !== undefined && {
          notifyOnReserve: dto.notifyOnReserve,
        }),
        ...(dto.flexMessageEnabled !== undefined && {
          flexMessageEnabled: dto.flexMessageEnabled,
        }),
        ...(dto.followFlexEnabled !== undefined && {
          followFlexEnabled: dto.followFlexEnabled,
        }),
        ...(dto.reservationMessageTemplate !== undefined && {
          reservationMessageTemplate: dto.reservationMessageTemplate || null,
        }),
        ...(dto.remindEnabled !== undefined && {
          remindEnabled: dto.remindEnabled,
        }),
        ...(dto.remindAt !== undefined && {
          remindAt,
        }),
        ...(shouldResetReminder && { remindedAt: null }),
        ...(dto.reminderMessageTemplate !== undefined && {
          reminderMessageTemplate: dto.reminderMessageTemplate || null,
        }),
        ...(dto.imageUrl !== undefined && { imageUrl: dto.imageUrl || null }),
        ...(dto.iconUrl !== undefined && { iconUrl: dto.iconUrl || null }),
        ...(categories !== null && {
          category: categories[0] ?? null,
          categories,
        }),
        ...(dto.tags !== undefined && {
          tags: normalizePortalCategoryTags(dto.tags),
        }),
        ...(dto.levelEnabled !== undefined && {
          levelEnabled: dto.levelEnabled,
        }),
        ...(dto.rosterGenderSort !== undefined && {
          rosterGenderSort: dto.rosterGenderSort,
        }),
        ...((dto.rosterShareEnabled !== undefined || approvalWillEnableShare) && {
          rosterShareEnabled:
            effectiveApprovalRequired || dto.rosterShareEnabled,
          ...(rosterShareToken && { rosterShareToken }),
        }),
        ...(approvalWillEnableShare && {
          rosterShareEnabled: true,
          ...(rosterShareToken && { rosterShareToken }),
        }),
        ...(dto.reserveActionStyle !== undefined && {
          reserveActionStyle: dto.reserveActionStyle || null,
        }),
        ...(dto.reviewCollectEnabled !== undefined && {
          reviewCollectEnabled: dto.reviewCollectEnabled,
        }),
        ...(dto.reviewCollectTiming !== undefined && {
          reviewCollectTiming: dto.reviewCollectTiming || null,
        }),
        ...(dto.reviewCollectDelayMin !== undefined && {
          reviewCollectDelayMin: dto.reviewCollectDelayMin ?? null,
        }),
      },
    });

    if (!current.collab || Object.keys(reminderSyncData).length === 0) {
      return updateEvent;
    }

    // コラボ申請元を正本とし、承諾側の閲覧専用イベントへリマインド設定を同期する。
    // collabReadOnlyで絞ることで、申請元やスーパー管理者が手動で紐付けた編集可能な
    // イベントを上書きしない。
    const [updatedEvent] = await this.prisma.$transaction([
      updateEvent,
      this.prisma.event.updateMany({
        where: {
          collabReadOnly: true,
          collabLink: { collabGroupId: current.collab.groupId },
        },
        data: reminderSyncData,
      }),
    ]);
    return updatedEvent;
  }

  async toggleRosterShare(tenantId: string, eventId: string, enabled: boolean) {
    const current = await this.findOne(tenantId, eventId);
    this.assertEventEditable(current);
    if (!enabled && current.bellApprovalRequired) {
      throw new BadRequestException(
        '承認制イベントでは参加者名簿の共有リンクを停止できません。',
      );
    }
    const rosterShareToken =
      enabled && !current.rosterShareToken
        ? this.generateRosterShareToken()
        : current.rosterShareToken;
    return this.prisma.event.update({
      where: { id: eventId },
      data: {
        rosterShareEnabled: enabled,
        ...(rosterShareToken && { rosterShareToken }),
      },
    });
  }

  async remove(tenantId: string, id: string) {
    const event = await this.findOne(tenantId, id);
    this.assertEventEditable(event);
    await this.prisma.reservation.deleteMany({ where: { eventId: id } });
    return this.prisma.event.delete({ where: { id } });
  }

  async getReservations(tenantId: string, eventId: string) {
    await this.findOne(tenantId, eventId);
    return this.prisma.reservation.findMany({
      where: { eventId, tenantId },
      include: {
        member: {
          select: {
            id: true,
            name: true,
            grade: true,
            gender: true,
            level: true,
            comment: true,
            customAnswers: true,
            lineUserId: true,
            lineDisplayName: true,
            linePictureUrl: true,
          },
        },
      },
      orderBy: [{ status: 'asc' }, { reservedAt: 'asc' }],
    });
  }

  async checkin(tenantId: string, eventId: string, memberId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: {
        tenantId,
        eventId,
        memberId,
        status: {
          in: [
            ReservationStatus.reserved,
            ReservationStatus.waiting_payment,
            ReservationStatus.attended,
          ],
        },
      },
      include: { member: true },
    });
    if (!reservation) throw new NotFoundException('予約が見つかりません');
    if (reservation.status === ReservationStatus.attended) {
      return {
        alreadyCheckedIn: true,
        memberName: reservation.member.name ?? '不明',
      };
    }
    if (
      reservation.status !== ReservationStatus.reserved &&
      reservation.status !== ReservationStatus.waiting_payment
    ) {
      throw new NotFoundException('有効な予約が見つかりません');
    }
    await this.prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: ReservationStatus.attended },
    });
    return {
      alreadyCheckedIn: false,
      memberName: reservation.member.name ?? '不明',
    };
  }

  async sendMessage(
    tenantId: string,
    eventId: string,
    content: string,
    sendLine: boolean,
  ) {
    const event = await this.findOne(tenantId, eventId);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    const reservations = await this.prisma.reservation.findMany({
      where: {
        eventId,
        tenantId,
        status: { in: ['reserved', 'attended', 'waiting_payment'] },
      },
      include: { member: true },
    });

    let lineSentCount = 0;

    for (const r of reservations) {
      if (sendLine && tenant?.lineChannelAccessToken) {
        await this.lineMessaging.sendPushMessage(
          tenant.lineChannelAccessToken,
          r.member.lineUserId,
          `【${event.title}】\n${content}`,
        );
        lineSentCount++;
      }
    }

    return { lineSentCount, total: reservations.length };
  }

  async sendRemind(tenantId: string, eventId: string) {
    const event = await this.findOne(tenantId, eventId);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant?.lineChannelAccessToken) return { sentCount: 0 };

    const reservations = await this.prisma.reservation.findMany({
      where: { eventId, tenantId, status: { in: ['reserved', 'attended'] } },
      include: { member: true },
    });

    for (const r of reservations) {
      await this.lineMessaging.sendRemind(
        tenant.lineChannelAccessToken,
        r.member.lineUserId,
        event.title,
        event.heldAt,
        event.location,
        event.reminderMessageTemplate ?? tenant.reminderMessageTemplate,
        {
          endAt: event.endAt,
          locationUrl: event.locationUrl,
          price: event.price,
          priceMale: event.priceMale,
          priceFemale: event.priceFemale,
          description: event.description,
          descriptionMale: event.descriptionMale,
          descriptionFemale: event.descriptionFemale,
          maleDelayMinutes: event.maleDelayMinutes,
          gender: r.member.gender,
          includeDescriptionByDefault: !event.reminderMessageTemplate?.trim(),
        },
      );
    }

    await this.prisma.event.update({
      where: { id: eventId },
      data: { remindedAt: new Date() },
    });

    return { sentCount: reservations.length };
  }

  async exportCsv(tenantId: string, eventId: string): Promise<string> {
    const event = await this.findOne(tenantId, eventId);
    const [reservations, tenant] = await Promise.all([
      this.prisma.reservation.findMany({
        where: { eventId, tenantId },
        include: { member: true },
        orderBy: { reservedAt: 'asc' },
      }),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { customProfileQuestions: true },
      }),
    ]);
    const customQuestions =
      (tenant?.customProfileQuestions as
        | { id: string; label: string }[]
        | null) ?? [];

    const csvCell = (value: string | number | null | undefined) => {
      const text = String(value ?? '');
      return `"${text.replace(/"/g, '""')}"`;
    };

    const header = [
      '名前',
      '年齢',
      '性別',
      'レベル',
      '一言',
      ...customQuestions.map((q) => q.label),
      '予約日時',
      'ステータス',
      '支払い状況',
    ]
      .map(csvCell)
      .join(',');
    // priceMale/priceFemaleを使う男女別価格イベントは、priceフィールド自体は0のまま
    // 未使用のため、price===0だけでは「無料」と誤判定してしまう。
    const isFreeEvent =
      event.price === 0 && event.priceMale == null && event.priceFemale == null;
    const rows = reservations.map((r) => {
      const statusLabel = this.statusLabel(r.status);
      const paymentLabel = r.paidAt
        ? '支払済'
        : isFreeEvent
          ? '無料'
          : '未払い';
      const date = new Date(r.reservedAt).toLocaleString('ja-JP', {
        timeZone: 'Asia/Tokyo',
      });
      const customAnswers =
        (r.member.customAnswers as Record<string, string | string[]> | null) ??
        {};
      const customCells = customQuestions.map((q) => {
        const value = customAnswers[q.id];
        return Array.isArray(value) ? value.join('、') : (value ?? '');
      });
      return [
        r.member.name,
        r.member.grade,
        r.member.gender,
        r.member.level,
        r.member.comment,
        ...customCells,
        date,
        statusLabel,
        paymentLabel,
      ]
        .map(csvCell)
        .join(',');
    });

    return [header, ...rows].join('\n');
  }

  private statusLabel(status: string): string {
    const map: Record<string, string> = {
      reserved: '参加確定',
      attended: '参加済',
      cancelled: 'キャンセル',
      waiting_payment: '支払待ち',
      waitlisted: '満席（未確定）',
    };
    return map[status] ?? status;
  }

  private validateEventDates(
    dto: UpdateEventDto,
    current?: {
      heldAt: Date;
      endAt: Date | null;
      remindAt: Date | null;
    },
  ) {
    const heldAt =
      dto.heldAt !== undefined ? new Date(dto.heldAt) : current?.heldAt;
    const endAt =
      dto.endAt !== undefined
        ? dto.endAt
          ? new Date(dto.endAt)
          : null
        : (current?.endAt ?? null);
    const remindAt =
      dto.remindAt !== undefined
        ? dto.remindAt
          ? new Date(dto.remindAt)
          : null
        : (current?.remindAt ?? null);

    if (!heldAt || Number.isNaN(heldAt.getTime())) {
      throw new BadRequestException('開始日時を正しく入力してください。');
    }
    if (endAt && Number.isNaN(endAt.getTime())) {
      throw new BadRequestException('終了日時を正しく入力してください。');
    }
    if (remindAt && Number.isNaN(remindAt.getTime())) {
      throw new BadRequestException('リマインド日時を正しく入力してください。');
    }
    if (endAt && endAt <= heldAt) {
      throw new BadRequestException('終了日時は開始日時より後にしてください。');
    }
    if (remindAt && remindAt >= heldAt) {
      throw new BadRequestException(
        'リマインド日時は開始日時より前にしてください。',
      );
    }

    return { heldAt, endAt, remindAt };
  }

  // ========== イベント変更通知 ==========

  async getChangeNotificationPreview(tenantId: string, eventId: string) {
    // collabReadOnly含む自テナントイベントならOK
    const event = await this.findOne(tenantId, eventId);
    const count = await this.prisma.reservation.count({
      where: {
        eventId,
        tenantId,
        status: { in: ['reserved', 'attended', 'waiting_payment'] },
      },
    });
    // lineUserId重複排除
    const rows = await this.prisma.reservation.findMany({
      where: {
        eventId,
        tenantId,
        status: { in: ['reserved', 'attended', 'waiting_payment'] },
      },
      select: { member: { select: { lineUserId: true } } },
    });
    const uniqueLineIds = new Set(rows.map((r) => r.member.lineUserId).filter(Boolean));
    return {
      eventTitle: event.title,
      totalReservations: count,
      uniqueLineRecipients: uniqueLineIds.size,
    };
  }

  async getChangeNotificationHistory(tenantId: string, eventId: string) {
    // validate access
    await this.findOne(tenantId, eventId);
    const rows = await this.prisma.$queryRaw<{
      id: string;
      notification_title: string;
      reason: string | null;
      new_location: string | null;
      new_time: string | null;
      sent_count: number;
      failed_count: number;
      is_test: boolean;
      sent_at: Date;
    }[]>`
      SELECT id, notification_title, reason, new_location, new_time,
             sent_count, failed_count, is_test, sent_at
      FROM event_change_notifications
      WHERE tenant_id = ${tenantId} AND event_id = ${eventId}
      ORDER BY sent_at DESC
      LIMIT 20
    `;
    return rows;
  }

  async sendChangeNotification(
    tenantId: string,
    eventId: string,
    dto: {
      notificationTitle: string;
      reason?: string;
      newLocation?: string;
      newTime?: string;
      newContent?: string;
      freeMessage?: string;
      isTest?: boolean;
      testLineUserId?: string;
    },
  ) {
    const event = await this.findOne(tenantId, eventId);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { lineChannelAccessToken: true, name: true },
    });
    if (!tenant?.lineChannelAccessToken) {
      throw new BadRequestException('LINE連携が設定されていません');
    }

    const message = this.buildChangeNotificationMessage(event.title, dto);

    if (dto.isTest) {
      if (!dto.testLineUserId) {
        throw new BadRequestException('テスト配信先のLINEユーザーIDが必要です');
      }
      await this.lineMessaging.sendPushMessage(
        tenant.lineChannelAccessToken,
        dto.testLineUserId,
        message,
      );
      await this.prisma.$executeRaw`
        INSERT INTO event_change_notifications
          (tenant_id, event_id, event_title, notification_title, reason, new_location, new_time, new_content, free_message, sent_count, failed_count, is_test)
        VALUES
          (${tenantId}, ${eventId}, ${event.title}, ${dto.notificationTitle},
           ${dto.reason ?? null}, ${dto.newLocation ?? null}, ${dto.newTime ?? null},
           ${dto.newContent ?? null}, ${dto.freeMessage ?? null}, ${1}, ${0}, ${true})
      `;
      return { sentCount: 1, failedCount: 0, total: 1, isTest: true };
    }

    // 本配信: 有効予約者を lineUserId で重複排除して送信
    const reservations = await this.prisma.reservation.findMany({
      where: {
        eventId,
        tenantId,
        status: { in: ['reserved', 'attended', 'waiting_payment'] },
      },
      select: { member: { select: { lineUserId: true } } },
    });

    const seen = new Set<string>();
    const recipients: string[] = [];
    for (const r of reservations) {
      const uid = r.member.lineUserId;
      if (uid && !seen.has(uid)) {
        seen.add(uid);
        recipients.push(uid);
      }
    }

    let sentCount = 0;
    let failedCount = 0;
    for (const lineUserId of recipients) {
      try {
        await this.lineMessaging.sendPushMessage(
          tenant.lineChannelAccessToken,
          lineUserId,
          message,
        );
        sentCount++;
      } catch {
        failedCount++;
      }
    }

    await this.prisma.$executeRaw`
      INSERT INTO event_change_notifications
        (tenant_id, event_id, event_title, notification_title, reason, new_location, new_time, new_content, free_message, sent_count, failed_count, is_test)
      VALUES
        (${tenantId}, ${eventId}, ${event.title}, ${dto.notificationTitle},
         ${dto.reason ?? null}, ${dto.newLocation ?? null}, ${dto.newTime ?? null},
         ${dto.newContent ?? null}, ${dto.freeMessage ?? null}, ${sentCount}, ${failedCount}, ${false})
    `;

    return { sentCount, failedCount, total: recipients.length, isTest: false };
  }

  private buildChangeNotificationMessage(
    eventTitle: string,
    dto: {
      notificationTitle: string;
      reason?: string;
      newLocation?: string;
      newTime?: string;
      newContent?: string;
      freeMessage?: string;
    },
  ): string {
    const lines: string[] = [];
    lines.push(`【変更通知】${eventTitle}`);
    lines.push('');
    if (dto.reason) {
      lines.push(dto.reason);
      lines.push('');
    }
    if (dto.newLocation) {
      lines.push(`■変更後の開催場所\n${dto.newLocation}`);
      lines.push('');
    }
    if (dto.newTime) {
      lines.push(`■変更後の開催時間\n${dto.newTime}`);
      lines.push('');
    }
    if (dto.newContent) {
      lines.push(`■変更後の開催内容\n${dto.newContent}`);
      lines.push('');
    }
    if (dto.freeMessage) {
      lines.push(dto.freeMessage);
      lines.push('');
    }
    lines.push('ご不便をおかけして申し訳ございません。');
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
}
