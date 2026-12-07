import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';
import { IsString, IsOptional, MaxLength, IsObject, IsArray } from 'class-validator';

const LINE_MARKETING_ALLOWED_TENANT_CODES = new Set(['45801967']);

// セグメントフィルター定義
export interface BlastFilter {
  gender?: string;             // 'male'|'female'|'other'
  grade?: string;              // 学年
  consentOnly?: boolean;       // true: 配信同意者のみ（default: true）
  customAnswers?: Record<string, string | string[]>; // { questionId: 期待値 or 期待値[] }
  hasReservation?: boolean;    // 予約あり/なし
  eventId?: string;            // 特定イベントの予約者
}

export class CreateBlastDto {
  @IsString() @MaxLength(100)
  name: string;

  @IsObject() @IsOptional()
  filter?: BlastFilter;

  @IsObject()
  message: { type: 'text'; text: string } | { type: 'flex'; altText: string; contents: unknown };
}

export class UpdateBlastDto {
  @IsString() @IsOptional() @MaxLength(100)
  name?: string;

  @IsObject() @IsOptional()
  filter?: BlastFilter;

  @IsObject() @IsOptional()
  message?: CreateBlastDto['message'];
}

@Injectable()
export class LineBlastService {
  private readonly logger = new Logger(LineBlastService.name);

  constructor(
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
  ) {}

  private async assertAllowed(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { code: true, plan: true } });
    if (!tenant?.code || !LINE_MARKETING_ALLOWED_TENANT_CODES.has(tenant.code)) {
      throw new ForbiddenException('LINEマーケティング機能はF-ONEのみ利用可能です');
    }
    if (tenant.plan === 'free' || !tenant.plan) {
      throw new ForbiddenException('LINEマーケティング機能はPROプランが必要です');
    }
    return tenant;
  }

  async findAll(tenantId: string) {
    await this.assertAllowed(tenantId);
    return this.prisma.lineBlast.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    await this.assertAllowed(tenantId);
    const blast = await this.prisma.lineBlast.findFirst({ where: { id, tenantId } });
    if (!blast) throw new NotFoundException('配信設定が見つかりません');
    return blast;
  }

  async create(tenantId: string, dto: CreateBlastDto) {
    await this.assertAllowed(tenantId);
    return this.prisma.lineBlast.create({
      data: {
        tenantId,
        name: dto.name,
        filter: (dto.filter ?? {}) as any,
        message: dto.message as any,
        status: 'draft',
      },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateBlastDto) {
    await this.findOne(tenantId, id);
    return this.prisma.lineBlast.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.filter !== undefined && { filter: dto.filter as any }),
        ...(dto.message !== undefined && { message: dto.message as any }),
      },
    });
  }

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    return this.prisma.lineBlast.delete({ where: { id } });
  }

  // 配信対象者プレビュー（送信前確認）
  async previewTargets(tenantId: string, filter: BlastFilter): Promise<{ count: number; sample: string[] }> {
    await this.assertAllowed(tenantId);
    const targets = await this.resolveTargets(tenantId, filter);
    return {
      count: targets.length,
      sample: targets.slice(0, 5).map((m) => m.lineDisplayName || m.lineUserId),
    };
  }

  // 一斉配信の実行（本番実行前に要承認）
  async execute(tenantId: string, id: string): Promise<{ sent: number; failed: number }> {
    await this.assertAllowed(tenantId);
    const blast = await this.findOne(tenantId, id);

    if (blast.status === 'sent') {
      throw new BadRequestException('この配信は既に送信済みです');
    }

    // LINE Channel Access Token取得
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { lineChannelAccessToken: true },
    });
    if (!tenant?.lineChannelAccessToken) {
      throw new BadRequestException('LINE Channel Access Tokenが設定されていません');
    }

    const filter = blast.filter as BlastFilter;
    const message = blast.message as CreateBlastDto['message'];
    const targets = await this.resolveTargets(tenantId, filter);

    // ステータスを送信中に更新
    await this.prisma.lineBlast.update({
      where: { id },
      data: { status: 'sending', targetCount: targets.length },
    });

    let sent = 0;
    let failed = 0;

    // LINE multicast API: 1回あたり最大500人
    const BATCH_SIZE = 500;
    const accessToken = tenant.lineChannelAccessToken;

    for (let i = 0; i < targets.length; i += BATCH_SIZE) {
      const batch = targets.slice(i, i + BATCH_SIZE);
      const userIds = batch.map((m) => m.lineUserId);

      try {
        await this.lineMessaging.multicastMessage(accessToken, userIds, message as any);
        sent += batch.length;
      } catch (err) {
        this.logger.error(`multicast failed for batch ${i / BATCH_SIZE}: ${err}`);
        failed += batch.length;
      }
    }

    await this.prisma.lineBlast.update({
      where: { id },
      data: {
        status: 'sent',
        sentCount: sent,
        failedCount: failed,
        sentAt: new Date(),
      },
    });

    this.logger.log(`LINE blast "${blast.name}" completed: sent=${sent} failed=${failed}`);
    return { sent, failed };
  }

  // セグメントフィルター適用
  private async resolveTargets(tenantId: string, filter: BlastFilter) {
    // デフォルト: 配信同意者のみ
    const consentOnly = filter.consentOnly !== false;

    const members = await this.prisma.member.findMany({
      where: {
        tenantId,
        ...(consentOnly ? { lineMarketingConsent: true } : {}),
        ...(filter.gender ? { gender: filter.gender } : {}),
        ...(filter.grade ? { grade: filter.grade } : {}),
        blockedAt: null,
      },
      select: {
        lineUserId: true,
        lineDisplayName: true,
        customAnswers: true,
        reservations: filter.hasReservation !== undefined || filter.eventId
          ? { select: { id: true, eventId: true } }
          : false,
      },
    });

    return members.filter((m) => {
      // カスタム回答フィルター
      if (filter.customAnswers) {
        const answers = m.customAnswers as Record<string, string | string[]> | null ?? {};
        for (const [qId, expected] of Object.entries(filter.customAnswers)) {
          const actual = answers[qId];
          const expectedArr = Array.isArray(expected) ? expected : [expected];
          const actualArr = Array.isArray(actual) ? actual : actual ? [actual] : [];
          const matches = expectedArr.some((e) => actualArr.includes(e));
          if (!matches) return false;
        }
      }

      // 予約有無フィルター
      if (filter.hasReservation === true) {
        const reservations = (m as any).reservations as { id: string; eventId: string }[] | undefined;
        if (!reservations?.length) return false;
      }
      if (filter.hasReservation === false) {
        const reservations = (m as any).reservations as { id: string; eventId: string }[] | undefined;
        if (reservations?.length) return false;
      }

      // 特定イベント予約フィルター
      if (filter.eventId) {
        const reservations = (m as any).reservations as { id: string; eventId: string }[] | undefined;
        if (!reservations?.some((r) => r.eventId === filter.eventId)) return false;
      }

      return true;
    });
  }
}
