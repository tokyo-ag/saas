import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  NotFoundException,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Plan, Prisma, ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BlogService } from '../blog/blog.service';
import {
  EventSocialProofService,
  normalizeEventSocialProofSettings,
} from '../event-social-proof/event-social-proof.service';
import { CollabService } from '../collab/collab.service';
import { ReservationsService } from '../reservations/reservations.service';
import { PayTosService } from '../pay-tos/pay-tos.service';

class UpdateRosterReservationDto {
  @IsOptional() @IsString() @MaxLength(100) referrer?: string;
  @IsOptional() @IsString() @MaxLength(1000) staffNote?: string;
}

class UpdateRosterApprovalDto {
  @IsIn([ReservationStatus.reserved, ReservationStatus.cancelled])
  status: ReservationStatus;
}


class AssignCollabTenantDto {
  @IsString() tenantId: string;
}

// Mirrors frontend/src/lib/lpTags.ts LOCATION_TAGS - kept in sync manually since Event.tags
// mixes location tags together with other tag groups (search tags etc.) in one flat array.
const LOCATION_TAG_SET = new Set([
  '東京',
  '千代田区',
  '中央区',
  '港区',
  '新宿区',
  '文京区',
  '台東区',
  '墨田区',
  '江東区',
  '品川区',
  '目黒区',
  '大田区',
  '世田谷区',
  '渋谷区',
  '中野区',
  '杉並区',
  '豊島区',
  '千川',
  '北区',
  '荒川区',
  '板橋区',
  '練馬区',
  '足立区',
  '葛飾区',
  '江戸川区',
  '武蔵野市',
  '三鷹市',
  '立川市',
  '八王子市',
  '町田市',
  '調布市',
  '吉祥寺',
  '埼玉',
  '千葉',
  '神奈川',
]);

type OfficialSiteRow = {
  status: string;
  hero_title: string;
  hero_lead: string;
  primary_cta_label: string;
  primary_cta_href: string;
  secondary_cta_label: string;
  secondary_cta_href: string;
  seo_title: string | null;
  seo_description: string | null;
  updated_at: Date;
};

type OfficialArticleRow = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  body: string;
  category: string | null;
  area_tags: string[];
  is_pillar: boolean;
  pillar_slug: string | null;
  target_keyword: string | null;
  cta_title: string | null;
  cta_description: string | null;
  cta_label: string | null;
  cta_href: string | null;
  og_image_url: string | null;
  status: string;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

@Controller('public')
export class PublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blogService: BlogService,
    private readonly eventSocialProofService: EventSocialProofService,
    private readonly collabService: CollabService,
    private readonly reservationsService: ReservationsService,
    private readonly payTos: PayTosService,
  ) {}

  // ─── 公開規約 ───────────────────────────────────────────────────────────────

  @Get('tos/current')
  getPublicCurrentTos() {
    return this.payTos.getCurrentVersion();
  }

  @Get('tos/versions')
  listPublicTosVersions() {
    return this.payTos.listPublishedVersions();
  }

  @Get('tos/versions/:idOrVersion')
  getPublicTosVersion(@Param('idOrVersion') idOrVersion: string) {
    return this.payTos.getVersionByIdOrVersion(idOrVersion);
  }

  private firstMarkdownImage(body: string | null | undefined) {
    const match = body?.match(/!\[[^\]]*]\(([^)]+)\)/);
    return match?.[1] ?? null;
  }

  private isNonParagraphLine(line: string): boolean {
    return (
      /^#{1,6}\s/.test(line) || // heading
      /^\{\{/.test(line) || // cta/events/circles block markers
      /^!\[.*?\]\(.*?\)$/.test(line) || // image
      /^\[!\[.*?\]\(.*?\)\]\(.*?\)$/.test(line) || // linked image
      /^-(?:b|n)?\s/.test(line) // list item
    );
  }

  private deriveExcerpt(body: string | null | undefined): string {
    // Only the first paragraph is used, never concatenated with later paragraphs -
    // otherwise the excerpt ends up repeating content that also appears in full further down.
    const collected: string[] = [];
    for (const raw of (body ?? '').split('\n')) {
      const line = raw.trim();
      if (!line || this.isNonParagraphLine(line)) {
        if (collected.length > 0) break;
        continue;
      }
      collected.push(
        line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_~`>|\\]/g, ''),
      );
    }
    return collected.join(' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  private publicEndAt(heldAt: Date, endAt: Date | null) {
    if (!endAt || endAt <= heldAt) return null;
    return endAt;
  }

  private mapCustomAnswers(
    customQuestions: { id: string; label: string }[],
    raw: Record<string, string | string[]> | null,
  ) {
    const answers = raw ?? {};
    return customQuestions
      .map((q) => ({ label: q.label, value: answers[q.id] }))
      .filter(
        (a): a is { label: string; value: string | string[] } =>
          !!a.value && a.value.length > 0,
      );
  }

  private genderSummary(
    reservations: { status: string; member: { gender: string | null } }[],
  ) {
    const active = reservations.filter((r) => r.status !== 'waitlisted');
    return {
      total: active.length,
      male: active.filter((r) => r.member.gender === '男性').length,
      female: active.filter((r) => r.member.gender === '女性').length,
      waitlisted: reservations.length - active.length,
    };
  }

  // このリンクは管理画面のトグルをONにした管理者が手動でコピーしてスタッフに
  // 配布する運営用のリンクであり、参加者向けの導線（予約ページ埋め込み等）
  // からは一切リンクしていない。学校名や自由記述などのカスタム質問回答
  // （回答時に「他の人には見られません」と案内しているもの）は含めない。
  @Get('roster/:token')
  async getRoster(@Param('token') token: string) {
    const event = await this.prisma.event.findFirst({
      where: { rosterShareToken: token, rosterShareEnabled: true },
      include: { tenant: { select: { referrerOptions: true } } },
    });
    if (!event) throw new NotFoundException('名簿が見つかりません');

    const reservations = await this.prisma.reservation.findMany({
      where: { eventId: event.id, status: { not: 'cancelled' } },
      include: {
        member: {
          select: {
            name: true,
            grade: true,
            gender: true,
            level: true,
            comment: true,
            linePictureUrl: true,
          },
        },
      },
      orderBy: event.rosterGenderSort
        ? [{ status: 'asc' }, { member: { gender: 'desc' } }, { reservedAt: 'asc' }]
        : [{ status: 'asc' }, { reservedAt: 'asc' }],
    });

    return {
      event: {
        title: event.title,
        heldAt: event.heldAt,
        location: event.location,
        locationHint: event.locationHint,
        levelEnabled: event.levelEnabled,
        bellApprovalRequired: event.bellApprovalRequired,
        referrerOptions: event.tenant.referrerOptions,
      },
      reservations: reservations.map((r) => ({
        id: r.id,
        name: r.member.name,
        grade: r.member.grade,
        gender: r.member.gender,
        level: r.member.level,
        comment: r.member.comment,
        linePictureUrl: r.member.linePictureUrl,
        status: r.status,
        waitlistOrder: r.waitlistOrder,
        referrer: r.referrer,
        staffNote: r.staffNote,
      })),
    };
  }

  // 運営が配布するこのページ限定の編集項目（紹介者・備考）。ログイン不要でリンクを
  // 知っている人なら更新できる想定なので、対象イベントをこのroster tokenで
  // 絞り込んだ上でしか更新できないようにする。
  @Patch('roster/:token/reservations/:reservationId')
  async updateRosterReservation(
    @Param('token') token: string,
    @Param('reservationId') reservationId: string,
    @Body() dto: UpdateRosterReservationDto,
  ) {
    const event = await this.prisma.event.findFirst({
      where: { rosterShareToken: token, rosterShareEnabled: true },
    });
    if (!event) throw new NotFoundException('名簿が見つかりません');

    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, eventId: event.id },
    });
    if (!reservation) throw new NotFoundException('予約が見つかりません');

    const updated = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: {
        ...(dto.referrer !== undefined && {
          referrer: dto.referrer.trim() || null,
        }),
        ...(dto.staffNote !== undefined && {
          staffNote: dto.staffNote.trim() || null,
        }),
      },
    });

    return {
      id: updated.id,
      referrer: updated.referrer,
      staffNote: updated.staffNote,
    };
  }

  @Patch('roster/:token/reservations/:reservationId/approval')
  async updateRosterApproval(
    @Param('token') token: string,
    @Param('reservationId') reservationId: string,
    @Body() dto: UpdateRosterApprovalDto,
  ) {
    const event = await this.prisma.event.findFirst({
      where: {
        rosterShareToken: token,
        rosterShareEnabled: true,
        bellApprovalRequired: true,
        tenant: { code: '11221185' },
      },
      select: { id: true, tenantId: true },
    });
    if (!event) throw new NotFoundException('承認リンクが見つかりません');
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, eventId: event.id },
      select: { status: true },
    });
    if (!reservation) throw new NotFoundException('申込が見つかりません');
    if (reservation.status !== ReservationStatus.pending_approval) {
      throw new NotFoundException('この申込はすでに処理されています');
    }
    return this.reservationsService.updateStatus(
      event.tenantId,
      reservationId,
      dto.status,
    );
  }

  // 合同開催（コラボイベント）の統合名簿。複数テナントのイベントをまたぐため、
  // このトークンだけで完結するCollabGroup経由でしかアクセスできないようにする。
  @Get('collab-roster/:token')
  getCollabRoster(@Param('token') token: string) {
    return this.collabService.getCombinedRoster(token);
  }

  @Patch('collab-roster/:token/reservations/:reservationId')
  updateCollabRosterReservation(
    @Param('token') token: string,
    @Param('reservationId') reservationId: string,
    @Body() dto: UpdateRosterReservationDto,
  ) {
    return this.collabService.updateReservationDetails(
      token,
      reservationId,
      dto,
    );
  }

  @Patch('collab-roster/:token/reservations/:reservationId/tenant')
  assignCollabRosterTenant(
    @Param('token') token: string,
    @Param('reservationId') reservationId: string,
    @Body() dto: AssignCollabTenantDto,
  ) {
    return this.collabService.assignReservationToTenant(
      token,
      reservationId,
      dto.tenantId,
    );
  }

  @Get('staff-view/:token/events')
  async getStaffViewEvents(@Param('token') token: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { staffViewToken: token, staffViewEnabled: true },
      select: { id: true, name: true, lineDisplayName: true },
    });
    if (!tenant) throw new NotFoundException('リンクが見つかりません');

    const now = new Date();
    const fourHoursAgo = new Date(now.getTime() - 4 * 60 * 60 * 1000);
    const events = await this.prisma.event.findMany({
      where: {
        tenantId: tenant.id,
        status: { not: 'draft' },
        OR: [{ endAt: { gte: now } }, { endAt: null, heldAt: { gte: fourHoursAgo } }],
      },
      include: {
        reservations: {
          where: { status: { not: 'cancelled' } },
          select: { status: true, member: { select: { gender: true } } },
        },
        collabLink: {
          include: {
            collabGroup: {
              include: {
                eventLinks: {
                  include: {
                    event: {
                      include: {
                        reservations: {
                          where: { status: { not: 'cancelled' } },
                          select: { status: true, member: { select: { gender: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { heldAt: 'asc' },
    });

    return {
      tenantName: tenant.name ?? tenant.lineDisplayName,
      events: events.map((e) => {
        const allReservations = e.collabLink
          ? e.collabLink.collabGroup.eventLinks.flatMap((l) => l.event.reservations)
          : e.reservations;
        return {
          id: e.id,
          title: e.title,
          status: e.status,
          heldAt: e.heldAt,
          location: e.location,
          locationHint: e.locationHint,
          capacity: e.capacity,
          isCollab: !!e.collabLink,
          ...this.genderSummary(allReservations),
        };
      }),
    };
  }

  @Get('staff-view/:token/events/:eventId')
  async getStaffViewEvent(
    @Param('token') token: string,
    @Param('eventId') eventId: string,
  ) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { staffViewToken: token, staffViewEnabled: true },
      select: { id: true, customProfileQuestions: true },
    });
    if (!tenant) throw new NotFoundException('リンクが見つかりません');

    const now = new Date();
    const fourHoursAgo = new Date(now.getTime() - 4 * 60 * 60 * 1000);
    const event = await this.prisma.event.findFirst({
      where: {
        id: eventId,
        tenantId: tenant.id,
        status: { not: 'draft' },
        OR: [{ endAt: { gte: now } }, { endAt: null, heldAt: { gte: fourHoursAgo } }],
      },
      include: { collabLink: { select: { collabGroupId: true } } },
    });
    if (!event) throw new NotFoundException('イベントが見つかりません');

    // コラボイベントなら同グループ全イベントの予約を合算する
    let eventIds = [event.id];
    // eventId → tenantId のマップ（コラボ時の団体別表示用）
    const tenantIdByEventId = new Map<string, string>([[event.id, tenant.id]]);
    let collabTenants: { tenantId: string; tenantName: string }[] = [];
    const collabGroupId = event.collabLink?.collabGroupId ?? null;

    if (event.collabLink) {
      const groupLinks = await this.prisma.collabEventLink.findMany({
        where: { collabGroupId: event.collabLink.collabGroupId },
        select: {
          eventId: true,
          event: {
            select: {
              tenantId: true,
              tenant: { select: { id: true, name: true, lineDisplayName: true } },
            },
          },
        },
      });
      eventIds = groupLinks.map((l) => l.eventId);
      const seenTenants = new Map<string, string>();
      for (const l of groupLinks) {
        const name = l.event.tenant.lineDisplayName ?? l.event.tenant.name ?? l.event.tenantId;
        tenantIdByEventId.set(l.eventId, l.event.tenantId);
        seenTenants.set(l.event.tenantId, name);
      }
      collabTenants = [...seenTenants.entries()].map(([tenantId, tenantName]) => ({ tenantId, tenantName }));
    }

    const reservations = await this.prisma.reservation.findMany({
      where: { eventId: { in: eventIds }, status: { not: 'cancelled' } },
      include: {
        member: {
          select: {
            name: true,
            grade: true,
            gender: true,
            level: true,
            comment: true,
            customAnswers: true,
            linePictureUrl: true,
            lineUserId: true,
            lineDisplayName: true,
          },
        },
      },
      orderBy: [{ status: 'asc' }, { reservedAt: 'asc' }],
    });

    // LINE IDやプロフィールで重複を自動検出する
    const normalize = (v?: string | null) =>
      (v ?? '').normalize('NFKC').replace(/[\s　]+/g, '').toLowerCase();
    const identityKeys = (r: typeof reservations[number]) => {
      const keys: string[] = [];
      if (r.member.lineUserId) keys.push(`line:${r.member.lineUserId}`);
      if (r.member.linePictureUrl) keys.push(`pic:${r.member.linePictureUrl}`);
      const dn = normalize(r.member.lineDisplayName);
      const nm = normalize(r.member.name);
      const gd = normalize(r.member.gender);
      if (dn && nm && gd) keys.push(`profile:${dn}:${nm}:${gd}`);
      return keys;
    };
    const byKey = new Map<string, string[]>();
    for (const r of reservations) {
      for (const key of identityKeys(r)) {
        const list = byKey.get(key) ?? [];
        list.push(r.id);
        byKey.set(key, list);
      }
    }
    const autoDupIds = new Set<string>();
    for (const ids of byKey.values()) {
      if (ids.length > 1) ids.forEach((id) => autoDupIds.add(id));
    }

    // 手動振り分けオーバーライド（collabグループがある場合のみ）
    const overrides = collabGroupId
      ? await this.prisma.collabDuplicateOverride.findMany({
          where: { collabGroupId },
          select: { reservationId: true, assignedTenantId: true, isDuplicate: true },
        })
      : [];
    const overrideById = new Map(overrides.map((o) => [o.reservationId, o]));

    const customQuestions =
      (tenant.customProfileQuestions as
        | { id: string; label: string }[]
        | null) ?? [];

    const mappedReservations = reservations.map((r) => {
      const override = overrideById.get(r.id) ?? null;
      const assignedTenantId = override?.assignedTenantId ?? tenantIdByEventId.get(r.eventId) ?? null;
      return {
        id: r.id,
        name: r.member.name,
        grade: r.member.grade,
        gender: r.member.gender,
        level: r.member.level,
        comment: r.member.comment,
        customAnswers: this.mapCustomAnswers(
          customQuestions,
          r.member.customAnswers as Record<string, string | string[]> | null,
        ),
        linePictureUrl: r.member.linePictureUrl,
        status: r.status,
        waitlistOrder: r.waitlistOrder,
        reservedAt: r.reservedAt,
        tenantId: assignedTenantId,
        isDuplicate: override?.isDuplicate ?? autoDupIds.has(r.id),
        paymentMethod: r.paymentMethod ?? null,
        finalPrice: r.finalPrice ?? null,
        doorCollectionAmount: r.doorCollectionAmount ?? null,
      };
    });

    const duplicateCount = mappedReservations.filter((r) => r.isDuplicate).length;

    return {
      event: {
        title: event.title,
        heldAt: event.heldAt,
        endAt: event.endAt,
        location: event.location,
        locationHint: event.locationHint,
        capacity: event.capacity,
        capacityMale: event.capacityMale,
        capacityFemale: event.capacityFemale,
        levelEnabled: event.levelEnabled,
        status: event.status,
        isCollab: !!event.collabLink,
        collabTenants,
        collabGroupId,
      },
      summary: { ...this.genderSummary(reservations), duplicateCount },
      reservations: mappedReservations,
    };
  }

  @Patch('staff-view/:token/events/:eventId/reservations/:reservationId/assign-tenant')
  async assignStaffViewReservationTenant(
    @Param('token') token: string,
    @Param('eventId') eventId: string,
    @Param('reservationId') reservationId: string,
    @Body() body: { tenantId: string },
  ) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { staffViewToken: token, staffViewEnabled: true },
      select: { id: true },
    });
    if (!tenant) throw new NotFoundException('リンクが見つかりません');

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, tenantId: tenant.id },
      include: { collabLink: { select: { collabGroupId: true } } },
    });
    if (!event?.collabLink) throw new NotFoundException('コラボグループが見つかりません');

    const { collabGroupId } = event.collabLink;
    const groupLinks = await this.prisma.collabEventLink.findMany({
      where: { collabGroupId },
      select: { event: { select: { tenantId: true } } },
    });
    const validTenantIds = new Set(groupLinks.map((l) => l.event.tenantId));
    if (!validTenantIds.has(body.tenantId)) {
      throw new NotFoundException('振り分け先の団体が見つかりません');
    }

    await this.prisma.collabDuplicateOverride.upsert({
      where: { reservationId },
      create: { collabGroupId, reservationId, isDuplicate: false, assignedTenantId: body.tenantId },
      update: { isDuplicate: false, assignedTenantId: body.tenantId },
    });
    return { reservationId, tenantId: body.tenantId };
  }

  @Patch('staff-view/:token/events/:eventId/reservations/:reservationId/status')
  async updateStaffViewReservationStatus(
    @Param('token') token: string,
    @Param('eventId') eventId: string,
    @Param('reservationId') reservationId: string,
    @Body() dto: UpdateRosterApprovalDto,
  ) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { staffViewToken: token, staffViewEnabled: true },
      select: { id: true },
    });
    if (!tenant) throw new NotFoundException('リンクが見つかりません');
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, eventId, tenantId: tenant.id },
      select: { id: true },
    });
    if (!reservation) throw new NotFoundException('予約が見つかりません');
    return this.reservationsService.updateStatus(
      tenant.id,
      reservationId,
      dto.status,
    );
  }

  @Patch('staff-view/:token/events/:eventId/reservations/cancel-all')
  async cancelAllStaffViewReservations(
    @Param('token') token: string,
    @Param('eventId') eventId: string,
  ) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { staffViewToken: token, staffViewEnabled: true },
      select: { id: true },
    });
    if (!tenant) throw new NotFoundException('リンクが見つかりません');
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, tenantId: tenant.id },
      select: { id: true },
    });
    if (!event) throw new NotFoundException('イベントが見つかりません');
    const reservations = await this.prisma.reservation.findMany({
      where: { eventId, tenantId: tenant.id, status: { not: 'cancelled' } },
      select: { id: true },
    });
    const results = await Promise.allSettled(
      reservations.map((reservation) =>
        this.reservationsService.updateStatus(
          tenant.id,
          reservation.id,
          ReservationStatus.cancelled,
        ),
      ),
    );
    return {
      cancelled: results.length,
      notificationErrors: results.filter((result) => result.status === 'rejected')
        .length,
    };
  }

  private mapOfficialSite(row: OfficialSiteRow) {
    return {
      status: row.status,
      heroTitle: row.hero_title,
      heroLead: row.hero_lead,
      primaryCtaLabel: row.primary_cta_label,
      primaryCtaHref: row.primary_cta_href,
      secondaryCtaLabel: row.secondary_cta_label,
      secondaryCtaHref: row.secondary_cta_href,
      seoTitle: row.seo_title,
      seoDescription: row.seo_description,
      updatedAt: row.updated_at,
    };
  }

  private mapOfficialArticle(row: OfficialArticleRow, includeBody = true) {
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      excerpt: row.excerpt || this.deriveExcerpt(row.body),
      ...(includeBody ? { body: row.body } : {}),
      category: row.category,
      areaTags: row.area_tags ?? [],
      isPillar: row.is_pillar,
      pillarSlug: row.pillar_slug,
      targetKeyword: row.target_keyword,
      ctaTitle: row.cta_title,
      ctaDescription: row.cta_description,
      ctaLabel: row.cta_label,
      ctaHref: row.cta_href,
      ogImageUrl: row.og_image_url,
      publishedAt: row.published_at,
      updatedAt: row.updated_at,
    };
  }

  private officialArticleSelect() {
    return Prisma.sql`
      SELECT
        id,
        title,
        slug,
        excerpt,
        body,
        category,
        area_tags,
        is_pillar,
        pillar_slug,
        target_keyword,
        cta_title,
        cta_description,
        cta_label,
        cta_href,
        og_image_url,
        status,
        published_at,
        created_at,
        updated_at
      FROM official_articles
    `;
  }

  @Get('events')
  async getEvents(
    @Query('category') category?: string,
    @Query('tag') tagParam?: string,
    @Query('typeTags') typeTagsParam?: string,
  ) {
    // typeTags (団体種別) broadens the query to every activity category for tenants matching any
    // of the given team-type tags, instead of being restricted to one category - so when present
    // it takes over from `category` entirely rather than being combined with it.
    const typeTags = typeTagsParam
      ? typeTagsParam
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
    // tag can be a comma-separated list (複数選択) - an event must match every selected tag (AND),
    // unlike typeTags above which broadens with OR semantics.
    const tags = tagParam
      ? tagParam
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const events = await this.prisma.event.findMany({
      where: {
        status: 'open',
        heldAt: { gte: new Date() },
        collabReadOnly: false,
        tenant: {
          deletedAt: null,
          bannedAt: null,
          code: { not: null },
          ...(typeTags.length > 0 ? { typeTags: { hasSome: typeTags } } : {}),
        },
        ...(typeTags.length === 0 && category
          ? {
              OR: [{ category }, { categories: { has: category } }],
            }
          : {}),
        ...(tags.length > 0 ? { tags: { hasEvery: tags } } : {}),
      },
      orderBy: { heldAt: 'asc' },
      include: {
        tenant: {
          select: {
            id: true,
            code: true,
            name: true,
            lineDisplayName: true,
            linePictureUrl: true,
            iconUrl: true,
            liffId: true,
            _count: {
              select: {
                liffAccesses: {
                  where: {
                    accessedAt: {
                      gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
                    },
                  },
                },
              },
            },
          },
        },
        reservations: {
          where: {
            status: { in: ['reserved', 'attended', 'waiting_payment'] },
          },
          select: { id: true },
        },
      },
    });

    return events.map((e) => ({
      id: e.id,
      tenantId: e.tenantId,
      tenantCode: e.tenant.code,
      title: e.title,
      heldAt: e.heldAt,
      location: e.location,
      locationHint: e.locationHint,
      price: e.price,
      priceMale: e.priceMale,
      priceFemale: e.priceFemale,
      capacity: e.capacity,
      reservedCount: e.reservations.length,
      iconUrl: e.iconUrl,
      imageUrl: e.imageUrl,
      category: e.category,
      categories: e.categories,
      tags: e.tags,
      viewCount: e.viewCount,
      tenantAccessCount: e.tenant._count.liffAccesses,
      tenant: {
        id: e.tenant.id,
        code: e.tenant.code,
        name: e.tenant.name,
        lineDisplayName: e.tenant.lineDisplayName,
        linePictureUrl: e.tenant.linePictureUrl,
        iconUrl: e.tenant.iconUrl,
      },
    }));
  }

  @Post('events/:id/view')
  async recordView(@Param('id') id: string) {
    await this.prisma.event.updateMany({
      where: { id },
      data: { viewCount: { increment: 1 } },
    });
    return { ok: true };
  }

  @Get('tenant-theme/:tenantId')
  async getTenantTheme(@Param('tenantId') tenantId: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: {
        OR: [{ id: tenantId }, { code: tenantId }],
        deletedAt: null,
        bannedAt: null,
      },
      select: {
        themeColor: true,
        publicPages: {
          where: { status: 'published' },
          orderBy: { updatedAt: 'desc' },
          take: 1,
          select: {
            accentColor: true,
            backgroundColor: true,
            backgroundOpacity: true,
            navColor: true,
            navOpacity: true,            reserveSettings: true,
            contactSettings: true,
            navigationSettings: true,
            designSettings: true,
            sectionSettings: true,
            socialSettings: true,
          },
        },
      },
    });
    const page = tenant?.publicPages?.[0] ?? null;
    return {
      themeColor: tenant?.themeColor ?? 'green',
      accentColor: page?.accentColor ?? null,
      backgroundColor: page?.backgroundColor ?? null,
      backgroundOpacity: page?.backgroundOpacity ?? null,
      navColor: page?.navColor ?? null,
      navOpacity: page?.navOpacity ?? null,

      reserveSettings: (page as { reserveSettings?: unknown } | null)?.reserveSettings ?? null,
      contactSettings: (page as { contactSettings?: unknown } | null)?.contactSettings ?? null,
      navigationSettings: (page as { navigationSettings?: unknown } | null)?.navigationSettings ?? null,
      designSettings: (page as { designSettings?: unknown } | null)?.designSettings ?? null,
      sectionSettings: (page as { sectionSettings?: unknown } | null)?.sectionSettings ?? null,
      socialSettings: (page as { socialSettings?: unknown } | null)?.socialSettings ?? null,
    };
  }

  @Get('sitemap-events')
  async getSitemapEvents() {
    const events = await this.prisma.event.findMany({
      where: {
        status: 'open',
        heldAt: { gte: new Date() },
        collabReadOnly: false,
        tenant: { deletedAt: null, bannedAt: null, code: { not: null }, ...this.indexableWhere() },
      },
      select: {
        id: true,
        updatedAt: true,
        tenant: { select: { code: true } },
      },
      orderBy: { heldAt: 'asc' },
    });
    return events
      .filter((e) => e.tenant.code)
      .map((e) => ({
        id: e.id,
        tenantCode: e.tenant.code!,
        updatedAt: e.updatedAt,
      }));
  }

  @Get('sitemap-tenants')
  async getSitemapTenants() {
    const tenants = await this.prisma.tenant.findMany({
      where: {
        deletedAt: null,
        bannedAt: null,
        code: { not: null },
        ...this.indexableWhere(),
      },
      select: { code: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });

    return tenants
      .filter((t) => t.code)
      .map((t) => ({ tenantCode: t.code!, updatedAt: t.updatedAt }));
  }

  @Get('sitemap-pages')
  async getSitemapPages() {
    const pages = await this.prisma.publicPage.findMany({
      where: {
        status: 'published',
        tenant: { deletedAt: null, bannedAt: null, code: { not: null }, ...this.indexableWhere() },
      },
      select: {
        slug: true,
        updatedAt: true,
        tenant: { select: { code: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return pages
      .filter((p) => p.tenant.code)
      .map((p) => ({
        tenantCode: p.tenant.code!,
        slug: p.slug,
        updatedAt: p.updatedAt,
      }));
  }

  @Get('sitemap-blog-posts')
  async getSitemapBlogPosts() {
    const posts = await this.prisma.blogPost.findMany({
      where: {
        status: 'published',
        tenant: { deletedAt: null, bannedAt: null, code: { not: null }, ...this.indexableWhere() },
      },
      select: {
        slug: true,
        updatedAt: true,
        publishedAt: true,
        tenant: { select: { code: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return posts
      .filter((p) => p.tenant.code)
      .map((p) => ({
        tenantCode: p.tenant.code!,
        slug: p.slug,
        updatedAt: p.updatedAt ?? p.publishedAt,
      }));
  }

  @Get('sitemap-reviews')
  async getSitemapReviews() {
    const tenants = await this.prisma.tenant.findMany({
      where: {
        deletedAt: null,
        bannedAt: null,
        code: { not: null },
        tenantReviews: { some: {} },
        ...this.indexableWhere(),
      },
      select: { code: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
    return tenants
      .filter((t) => t.code)
      .map((t) => ({ tenantCode: t.code!, updatedAt: t.updatedAt }));
  }

  @Get('sitemap-official-articles')
  async getSitemapOfficialArticles() {
    const rows = await this.prisma.$queryRaw<OfficialArticleRow[]>(Prisma.sql`
      ${this.officialArticleSelect()}
      WHERE status = 'published'
      ORDER BY COALESCE(published_at, updated_at) DESC
    `);
    return rows.map((row) => ({
      slug: row.slug,
      category: row.category,
      areaTags: row.area_tags ?? [],
      updatedAt: row.updated_at,
    }));
  }

  @Get('official-site')
  async getOfficialSite() {
    const rows = await this.prisma.$queryRaw<OfficialSiteRow[]>(Prisma.sql`
      SELECT
        status,
        hero_title,
        hero_lead,
        primary_cta_label,
        primary_cta_href,
        secondary_cta_label,
        secondary_cta_href,
        seo_title,
        seo_description,
        updated_at
      FROM official_site_settings
      WHERE id = 'default' AND status = 'published'
      LIMIT 1
    `);
    if (!rows[0]) throw new NotFoundException('Official site not found');
    return this.mapOfficialSite(rows[0]);
  }

  @Get('official-articles')
  async listOfficialArticles(
    @Query('limit') limitParam?: string,
    @Query('category') category?: string,
    @Query('area') area?: string,
  ) {
    const requestedLimit = parseInt(limitParam ?? '20', 10);
    const limit = Math.min(
      Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 20, 1),
      150,
    );
    const rows = await this.prisma.$queryRaw<OfficialArticleRow[]>(Prisma.sql`
      ${this.officialArticleSelect()}
      WHERE status = 'published'
        ${category ? Prisma.sql`AND category = ${category}` : Prisma.empty}
        ${area ? Prisma.sql`AND ${area} = ANY(area_tags)` : Prisma.empty}
      ORDER BY COALESCE(published_at, updated_at) DESC
      LIMIT ${limit}
    `);
    return rows.map((row) => this.mapOfficialArticle(row, false));
  }

  @Get('official-articles/:slug')
  async getOfficialArticle(@Param('slug') slug: string) {
    const rows = await this.prisma.$queryRaw<OfficialArticleRow[]>(Prisma.sql`
      ${this.officialArticleSelect()}
      WHERE status = 'published' AND slug = ${slug}
      LIMIT 1
    `);
    if (!rows[0]) throw new NotFoundException('Article not found');
    return this.mapOfficialArticle(rows[0], true);
  }

  @Get('events/:eventId')
  async getEventDetail(@Param('eventId') eventId: string) {
    const event = await this.prisma.event.findFirst({
      where: {
        id: eventId,
        status: { not: 'draft' },
        tenant: { deletedAt: null, bannedAt: null },
      },
      include: {
        tenant: {
          select: {
            code: true,
            name: true,
            lineDisplayName: true,
            linePictureUrl: true,
            iconUrl: true,
            liffId: true,
            isIndexAllowed: true,
            plan: true,
            indexExempt: true,
            eventSocialProofSettings: true,
            publicPages: {
              take: 1,
              select: { reserveSettings: true, contactSettings: true, navigationSettings: true, designSettings: true, sectionSettings: true, socialSettings: true },
            },
          },
        },
        reservations: {
          where: {
            status: { in: ['reserved', 'attended', 'waiting_payment'] },
          },
          select: { id: true, member: { select: { gender: true } } },
        },
        collabLink: {
          select: {
            collabGroup: {
              select: {
                eventLinks: {
                  select: {
                    event: {
                      select: {
                        id: true,
                        collabReadOnly: true,
                        tenant: { select: { code: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!event) throw new NotFoundException('Event not found');
    const now = new Date();
    const isEnded =
      event.status !== 'open' ||
      (event.endAt ? event.endAt < now : event.heldAt < now);
    const reservedCountMale = event.reservations.filter(
      (r) => r.member.gender === '男性',
    ).length;
    const reservedCountFemale = event.reservations.filter(
      (r) => r.member.gender === '女性',
    ).length;
    const socialProofInputs =
      await this.eventSocialProofService.expandForCollab([
        {
          id: event.id,
          bellGenderRatioAuto: event.bellGenderRatioAuto,
          category: event.category,
          categories: event.categories,
          reservations: event.reservations,
        },
      ]);
    const socialProofByEvent = this.eventSocialProofService.buildForEvents(
      event.tenantId,
      event.tenant.eventSocialProofSettings,
      socialProofInputs,
    );
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      descriptionMale: event.descriptionMale,
      descriptionFemale: event.descriptionFemale,
      heldAt: event.heldAt,
      endAt: this.publicEndAt(event.heldAt, event.endAt),
      location: event.location,
      locationUrl: event.locationUrl,
      locationHint: event.locationHint,
      price: event.price,
      priceMale: event.priceMale,
      priceFemale: event.priceFemale,
      capacity: event.capacity,
      capacityMale: event.capacityMale,
      capacityFemale: event.capacityFemale,
      reservedCount: event.reservations.length,
      reservedCountMale,
      reservedCountFemale,
      socialProof: socialProofByEvent.get(event.id) ?? null,
      genderCapacityRevealThreshold: normalizeEventSocialProofSettings(
        event.tenant.eventSocialProofSettings,
      ).genderCapacityRevealThreshold,
      imageUrl: event.imageUrl,
      iconUrl: event.iconUrl,
      category: event.category,
      categories: event.categories,
      tags: event.tags,
      tenantCode: event.tenant.code,
      liffId: event.tenant.liffId,
      tenantName: event.tenant.lineDisplayName ?? event.tenant.name,
      tenantIconUrl: event.tenant.linePictureUrl ?? event.tenant.iconUrl,
      isIndexAllowed: this.effectiveIsIndexAllowed({ isIndexAllowed: event.tenant.isIndexAllowed, plan: event.tenant.plan, indexExempt: (event.tenant as { indexExempt?: boolean }).indexExempt ?? false }),

      reserveSettings: (event.tenant.publicPages[0] as { reserveSettings?: unknown } | undefined)?.reserveSettings ?? null,
      contactSettings: (event.tenant.publicPages[0] as { contactSettings?: unknown } | undefined)?.contactSettings ?? null,
      navigationSettings: (event.tenant.publicPages[0] as { navigationSettings?: unknown } | undefined)?.navigationSettings ?? null,
      designSettings: (event.tenant.publicPages[0] as { designSettings?: unknown } | undefined)?.designSettings ?? null,
      sectionSettings: (event.tenant.publicPages[0] as { sectionSettings?: unknown } | undefined)?.sectionSettings ?? null,
      socialSettings: (event.tenant.publicPages[0] as { socialSettings?: unknown } | undefined)?.socialSettings ?? null,
      reserveActionStyle: event.reserveActionStyle,
      collabReadOnly: event.collabReadOnly,
      collabCanonicalEventId: (() => {
        if (!event.collabReadOnly || !event.collabLink) return null;
        const siblings = event.collabLink.collabGroup.eventLinks;
        const parent = siblings.find((l) => !l.event.collabReadOnly && l.event.id !== event.id);
        return parent?.event.id ?? null;
      })(),
      collabCanonicalTenantCode: (() => {
        if (!event.collabReadOnly || !event.collabLink) return null;
        const siblings = event.collabLink.collabGroup.eventLinks;
        const parent = siblings.find((l) => !l.event.collabReadOnly && l.event.id !== event.id);
        return parent?.event.tenant?.code ?? null;
      })(),
      isEnded,
    };
  }

  @Get('portal-tenants')
  async getPortalTenants() {
    const tenants = await this.prisma.tenant.findMany({
      where: {
        deletedAt: null,
        bannedAt: null,
        code: { not: null },
        portalListed: true,
        ...this.indexableWhere(),
      },
      select: {
        id: true,
        code: true,
        name: true,
        lineDisplayName: true,
        linePictureUrl: true,
        iconUrl: true,
        description: true,
        tags: true,
        typeTags: true,
        activityTags: true,
        tenantAttributes: true,
        portalCategory: true,
        tenantAreaTags: true,
        plan: true,
        tenantReviews: {
          where: { isPublished: true },
          select: { soloParticipation: true, skillLevel: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return tenants.map(({ tenantReviews, ...t }) => {
      const soloAnswers = tenantReviews.filter((r) => r.soloParticipation);
      const soloAloneCount = soloAnswers.filter((r) => r.soloParticipation === 'solo').length;
      const soloParticipationRate = soloAnswers.length > 0
        ? Math.round((soloAloneCount / soloAnswers.length) * 100)
        : null;
      const skillValues = tenantReviews.filter((r) => r.skillLevel != null).map((r) => r.skillLevel!);
      const skillLevel = skillValues.length > 0
        ? Math.round((skillValues.reduce((a, b) => a + b, 0) / skillValues.length) * 10) / 10
        : null;
      const iconUrl = t.iconUrl && t.iconUrl !== t.linePictureUrl ? t.iconUrl : null;
      return { ...t, iconUrl, soloParticipationRate, skillLevel };
    });
  }

  @Get('tenants/:tenantCode/portal-stats')
  async getPortalStats(@Param('tenantCode') tenantCode: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: this.tenantByCodeOrSlug(tenantCode),
      select: { id: true, portalCategory: true },
    });
    if (!tenant) throw new NotFoundException('団体が見つかりません');

    const reviews = await this.prisma.tenantReview.findMany({
      where: { tenantId: tenant.id, isPublished: true },
      select: { soloParticipation: true, skillLevel: true },
    });

    const soloAnswers = reviews.filter((r) => r.soloParticipation);
    const soloCount = soloAnswers.length;
    const soloAloneCount = soloAnswers.filter((r) => r.soloParticipation === 'solo').length;
    const soloParticipationRate = soloCount > 0 ? Math.round((soloAloneCount / soloCount) * 100) : null;

    const skillAnswers = reviews.filter((r) => r.skillLevel != null).map((r) => r.skillLevel!);
    const skillLevel = skillAnswers.length > 0
      ? Math.round((skillAnswers.reduce((a, b) => a + b, 0) / skillAnswers.length) * 10) / 10
      : null;

    return {
      soloParticipationRate,
      soloCount,
      skillLevel,
      skillLevelCount: skillAnswers.length,
    };
  }

  @Get('pickup-items')
  async getPublicPickupItems() {
    const items = await this.prisma.pickupItem.findMany({
      where: { active: true },
      orderBy: { sortOrder: 'asc' },
    });
    const tenantIds = items
      .filter((i) => i.itemType === 'tenant' && i.itemId)
      .map((i) => i.itemId as string);
    const tenantMap = new Map<string, { id: string; code: string | null; name: string; linePictureUrl: string | null; iconUrl: string | null }>();
    if (tenantIds.length > 0) {
      const tenants = await this.prisma.tenant.findMany({
        where: { id: { in: tenantIds }, deletedAt: null, bannedAt: null },
        select: { id: true, code: true, name: true, linePictureUrl: true, iconUrl: true },
      });
      for (const t of tenants) tenantMap.set(t.id, t);
    }
    return items.map((item) => ({
      id: item.id,
      itemType: item.itemType,
      itemId: item.itemId,
      sortOrder: item.sortOrder,
      tenant: item.itemType === 'tenant' ? (tenantMap.get(item.itemId ?? '') ?? null) : null,
    }));
  }

  @Get('tenants')
  async getTenants(
    @Query('activityTag') activityTag?: string,
    @Query('typeTags') typeTagsParam?: string,
    @Query('area') area?: string,
    @Query('limit') limitParam?: string,
  ) {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const requestedLimit = parseInt(limitParam ?? '10', 10);
    const limit = Math.min(
      Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 10, 1),
      50,
    );
    // typeTags (団体種別: インカレサークル/学生団体/...) is an alternate filter to activityTag -
    // when given, it takes over entirely (OR-matched across every activity category) instead of
    // being combined with activityTag, since callers use it specifically to broaden beyond one category.
    const typeTags = typeTagsParam
      ? typeTagsParam
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const tenants = await this.prisma.tenant.findMany({
      where: {
        deletedAt: null,
        bannedAt: null,
        code: { not: null },
        ...(typeTags.length > 0
          ? { typeTags: { hasSome: typeTags } }
          : activityTag
            ? { activityTags: { has: activityTag } }
            : {}),
        ...(area
          ? {
              events: {
                some: { tags: { has: area }, status: { not: 'draft' } },
              },
            }
          : {}),
      },
      include: {
        _count: {
          select: {
            members: true,
            events: true,
            liffAccesses: { where: { accessedAt: { gte: since } } },
          },
        },
        // Search tags (初心者大歓迎 etc.) live on Event, not Tenant - collect them from the
        // same events that qualify this tenant for the current area, so callers (e.g. the
        // area-hub FAQ) can tell what the tenant's local activity actually offers.
        events: {
          where: {
            status: { not: 'draft' },
            ...(area ? { tags: { has: area } } : {}),
          },
          select: { tags: true },
        },
        publicPages: {
          where: { status: 'published' },
          take: 1,
          select: { slug: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    const ranked = tenants
      .map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        description: t.description,
        tags: t.tags,
        typeTags: t.typeTags,
        activityTags: t.activityTags,
        eventTags: Array.from(new Set(t.events.flatMap((e) => e.tags))),
        lineDisplayName: t.lineDisplayName,
        linePictureUrl: t.linePictureUrl ?? t.iconUrl,
        memberCount: t._count.members,
        eventCount: t._count.events,
        accessCount: t._count.liffAccesses,
        updatedAt: t.updatedAt,
        pages: t.publicPages.map((p) => ({ slug: p.slug })),
      }))
      .sort((a, b) => b.accessCount - a.accessCount);

    return ranked.slice(0, limit);
  }

  @Get('tenants/area-tag-counts')
  async getTenantAreaTagCounts(@Query('category') category?: string) {
    if (!category) return [];

    const tenants = await this.prisma.tenant.findMany({
      where: {
        deletedAt: null,
        bannedAt: null,
        code: { not: null },
        activityTags: { has: category },
      },
      select: {
        id: true,
        events: {
          where: { status: { not: 'draft' } },
          select: { tags: true },
        },
      },
    });

    const tenantCountByArea = new Map<string, number>();
    for (const tenant of tenants) {
      const areasForTenant = new Set<string>();
      for (const event of tenant.events) {
        for (const tag of event.tags) {
          if (LOCATION_TAG_SET.has(tag)) areasForTenant.add(tag);
        }
      }
      for (const area of areasForTenant) {
        tenantCountByArea.set(area, (tenantCountByArea.get(area) ?? 0) + 1);
      }
    }

    return Array.from(tenantCountByArea.entries())
      .map(([area, count]) => ({ area, count }))
      .sort((a, b) => b.count - a.count || a.area.localeCompare(b.area, 'ja'));
  }

  @Get('area-hub-settings')
  async getAreaHubSetting(
    @Query('category') category?: string,
    @Query('area') area?: string,
  ) {
    if (!category) return null;
    return this.prisma.areaHubSetting.findUnique({
      where: { category_area: { category, area: area ?? '' } },
    });
  }

  // Accepts either the numeric tenant code (e.g. "18285255") or a published page slug
  // (e.g. "gakuori") so that human-readable URLs like /clubs/gakuori resolve correctly.
  private tenantByCodeOrSlug(codeOrSlug: string) {
    return {
      deletedAt: null as null,
      bannedAt: null as null,
      OR: [
        { code: codeOrSlug },
        { publicPages: { some: { slug: codeOrSlug, status: 'published' as const } } },
      ],
    };
  }

  /** プランによる強制noindexを含む実効インデックス判定条件 */
  private indexableWhere() {
    return {
      isIndexAllowed: true,
      OR: [
        { plan: { not: Plan.free } },
        { indexExempt: true },
      ],
    } as Prisma.TenantWhereInput;
  }

  /** tenant.isIndexAllowed の実効値を計算（plan強制noindex + 例外考慮） */
  private effectiveIsIndexAllowed(tenant: { isIndexAllowed: boolean; plan: Plan; indexExempt: boolean }): boolean {
    return tenant.indexExempt || (tenant.plan !== Plan.free && tenant.isIndexAllowed);
  }

  @Get('tenants/:tenantCode')
  async getTenantByCode(@Param('tenantCode') tenantCode: string) {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const tenant = await this.prisma.tenant.findFirst({
      where: this.tenantByCodeOrSlug(tenantCode),
      include: {
        _count: {
          select: {
            members: true,
            events: true,
            liffAccesses: { where: { accessedAt: { gte: since } } },
          },
        },
        events: {
          where: { status: 'open', OR: [{ endAt: { gte: new Date() } }, { endAt: null, heldAt: { gte: new Date(Date.now() - 4 * 60 * 60 * 1000) } }] },
          orderBy: { heldAt: 'asc' },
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
        },
        publicPages: {
          where: { status: 'published' },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            title: true,
            slug: true,
            seoDescription: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!tenant) throw new NotFoundException('Tenant not found');

    const socialProofInputs =
      await this.eventSocialProofService.expandForCollab(tenant.events);
    const socialProofByEvent = this.eventSocialProofService.buildForEvents(
      tenant.id,
      tenant.eventSocialProofSettings,
      socialProofInputs,
    );

    const tenantName = tenant.lineDisplayName ?? tenant.name;
    const publicTenant = {
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      description: tenant.description,
      reviewsSeoDescription: tenant.reviewsSeoDescription,
      eventsSeoTitle: tenant.eventsSeoTitle,
      eventsSeoDescription: tenant.eventsSeoDescription,
      showEventsIntroText: tenant.showEventsIntroText,
      tags: tenant.tags,
      typeTags: tenant.typeTags,
      activityTags: tenant.activityTags,
      lineDisplayName: tenant.lineDisplayName,
      linePictureUrl: tenant.linePictureUrl ?? tenant.iconUrl,
      memberCount: tenant._count.members,
      eventCount: tenant._count.events,
      accessCount: tenant._count.liffAccesses,
      liffId: tenant.liffId,
      liffEventView: tenant.liffEventView,
      pages: tenant.publicPages,
      isIndexAllowed: this.effectiveIsIndexAllowed({ isIndexAllowed: tenant.isIndexAllowed, plan: tenant.plan, indexExempt: (tenant as { indexExempt?: boolean }).indexExempt ?? false }),
      plan: tenant.plan,
    };

    return {
      ...publicTenant,
      events: tenant.events.map((e) => ({
        id: e.id,
        tenantId: e.tenantId,
        tenantCode: tenant.code,
        title: e.title,
        heldAt: e.heldAt,
        endAt: this.publicEndAt(e.heldAt, e.endAt),
        location: e.location,
        locationHint: e.locationHint,
        price: e.price,
        priceMale: e.priceMale,
        priceFemale: e.priceFemale,
        capacity: e.capacity,
        reservedCount: e.reservations.length,
        socialProof: socialProofByEvent.get(e.id) ?? null,
        iconUrl: e.iconUrl,
        imageUrl: e.imageUrl,
        category: e.category,
        categories: e.categories,
        tags: e.tags,
        viewCount: e.viewCount,
        tenantAccessCount: tenant._count.liffAccesses,
        tenant: {
          id: tenant.id,
          code: tenant.code,
          name: tenant.name,
          lineDisplayName: tenantName,
          linePictureUrl: tenant.linePictureUrl ?? tenant.iconUrl,
          iconUrl: tenant.iconUrl,
        },
      })),
    };
  }

  /** 旧スラッグから現在のスラッグを検索（恒久リダイレクト用） */
  @Get('tenants/:tenantCode/resolve-slug/:oldSlug')
  async resolveOldSlug(
    @Param('tenantCode') tenantCode: string,
    @Param('oldSlug') oldSlug: string,
  ) {
    const tenant = await this.prisma.tenant.findFirst({
      where: this.tenantByCodeOrSlug(tenantCode),
      select: { id: true },
    });
    if (!tenant) return null;
    const history = await this.prisma.tenantSlugHistory.findFirst({
      where: { tenantId: tenant.id, oldSlug },
      orderBy: { changedAt: 'desc' },
      select: { newSlug: true },
    });
    if (!history) return null;
    // Follow the chain to the current slug
    const page = await this.prisma.publicPage.findFirst({
      where: { tenantId: tenant.id, slug: history.newSlug, status: 'published' },
      select: { slug: true },
    });
    return page ? { newSlug: page.slug } : { newSlug: history.newSlug };
  }

  @Get('tenants/:tenantCode/pages/:slug')
  async getTenantPage(
    @Param('tenantCode') tenantCode: string,
    @Param('slug') slug: string,
  ) {
    const page = await this.prisma.publicPage.findFirst({
      where: {
        slug,
        status: 'published',
        tenant: this.tenantByCodeOrSlug(tenantCode),
      },
      include: {
        tenant: {
          select: {
            id: true,
            code: true,
            name: true,
            description: true,
            lineDisplayName: true,
            linePictureUrl: true,
            iconUrl: true,
            liffId: true,
            isIndexAllowed: true,
            indexExempt: true,
            plan: true,
          },
        },
      },
    });

    if (!page) throw new NotFoundException('Public page not found');

    return {
      id: page.id,
      title: page.title,
      slug: page.slug,
      subtitle: page.subtitle,
      body: page.body,
      coverImageUrl: page.coverImageUrl,
      imageUrls: page.imageUrls,
      imageCaptions: page.imageCaptions,
      dividerText: page.dividerText,
      textColor: page.textColor,
      accentColor: page.accentColor,
      backgroundColor: page.backgroundColor,
      backgroundOpacity:
        (page as { backgroundOpacity?: number | null }).backgroundOpacity ??
        null,
      navColor: page.navColor,
      navOpacity: page.navOpacity,
      imageLayout: page.imageLayout,
      heroImageMode: page.heroImageMode,
      heroNavPosition: page.heroNavPosition,
      heroImagePosition: page.heroImagePosition,
      heroTextPosition: page.heroTextPosition,
      heroTextX: page.heroTextX,
      heroTextY: page.heroTextY,
      heroTextWidth: page.heroTextWidth,
      buttonBgColor: page.buttonBgColor,
      buttonBgOpacity: page.buttonBgOpacity,
      buttonTextOpacity: page.buttonTextOpacity,
      blocks: page.blocks,
      heroOverlayOpacity: page.heroOverlayOpacity,
      heroOverlayColor: page.heroOverlayColor,
      reserveViewStyle: page.reserveViewStyle,
      fontFamily: page.fontFamily,
      titleFont: page.titleFont,
      titleColor: page.titleColor,
      subtitleFont: page.subtitleFont,
      subtitleSize: page.subtitleSize,
      subtitleColor: page.subtitleColor,
      titleSize: page.titleSize,
      titleAlign: page.titleAlign,
      bodySize: page.bodySize,
      layoutVariant: page.layoutVariant,
      aboutLabel: page.aboutLabel,
      reserveLabel: page.reserveLabel,
      blogLabel: page.blogLabel,
      contactLabel: page.contactLabel,
      buttonStyle: page.buttonStyle,
      buttonLayout: page.buttonLayout,
      buttonOpacity: page.buttonOpacity,
      buttonRadius: page.buttonRadius,
      buttonSize: (page as { buttonSize?: number | null }).buttonSize ?? null,
      subtitleMarginTop: page.subtitleMarginTop,
      headerText: page.headerText,

      reserveSettings: (page as { reserveSettings?: unknown }).reserveSettings ?? null,
      contactSettings: (page as { contactSettings?: unknown }).contactSettings ?? null,
      navigationSettings: (page as { navigationSettings?: unknown }).navigationSettings ?? null,
      designSettings: (page as { designSettings?: unknown }).designSettings ?? null,
      sectionSettings: (page as { sectionSettings?: unknown }).sectionSettings ?? null,
      socialSettings: (page as { socialSettings?: unknown }).socialSettings ?? null,
      rendererType: (page as { rendererType?: string | null }).rendererType ?? null,
      seoTitle: page.seoTitle,
      seoDescription: page.seoDescription,
      orgNameDisplayType: page.orgNameDisplayType,
      orgLogoWordmarkUrl: page.orgLogoWordmarkUrl,
      orgLogoWordmarkAlt: page.orgLogoWordmarkAlt,
      orgLogoWordmarkSize:
        (page as { orgLogoWordmarkSize?: number | null }).orgLogoWordmarkSize ??
        null,
      publishedAt: page.publishedAt,
      updatedAt: page.updatedAt,
      tenant: {
        ...page.tenant,
        linePictureUrl: page.tenant.linePictureUrl ?? page.tenant.iconUrl,
        isIndexAllowed: this.effectiveIsIndexAllowed({ isIndexAllowed: page.tenant.isIndexAllowed, plan: page.tenant.plan, indexExempt: page.tenant.indexExempt }),
      },
    };
  }

  @Get('tenants/:tenantCode/reviews')
  async listTenantReviews(@Param('tenantCode') tenantCode: string) {
    const reviews = await this.prisma.tenantReview.findMany({
      where: {
        isPublished: true,
        tenant: this.tenantByCodeOrSlug(tenantCode),
      },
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

  @Get('tenants/:tenantCode/blog')
  async listBlogPosts(@Param('tenantCode') tenantCode: string) {
    const posts = await this.prisma.blogPost.findMany({
      where: {
        status: 'published',
        tenant: this.tenantByCodeOrSlug(tenantCode),
      },
      orderBy: { publishedAt: 'desc' },
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        body: true,
        tags: true,
        publishedAt: true,
        createdAt: true,
      },
    });
    return posts.map(({ body, ...post }) => ({
      ...post,
      coverImageUrl: this.firstMarkdownImage(body),
    }));
  }

  @Get('tenants/:tenantCode/blog/:slug')
  async getBlogPost(
    @Param('tenantCode') tenantCode: string,
    @Param('slug') slug: string,
  ) {
    return this.blogService.getPublic(tenantCode, slug);
  }

  @Get('blog')
  async listBlogByTags(
    @Query('tags') tagsParam: string,
    @Query('limit') limitParam?: string,
  ) {
    const tags = tagsParam
      ? tagsParam
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
    if (tags.length === 0) return [];
    const limit = Math.min(parseInt(limitParam ?? '10', 10) || 10, 30);
    return this.blogService.listByTags(tags, limit);
  }
}
