import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';

export class RecordConsentDto {
  @IsString() tosVersionId!: string;
  @IsBoolean() consentTerms!: boolean;
  @IsBoolean() consentExternal!: boolean;
  @IsBoolean() consentRisk!: boolean;
  @IsBoolean() consentFee!: boolean;
}

export class CreateTosVersionDto {
  @IsString() @MinLength(1) @MaxLength(20) version!: string;
  @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @IsString() @MinLength(1) content!: string;
  @IsOptional() @IsString() @MaxLength(500) changeNote?: string;
  @IsOptional() effectiveAt?: string;
}

export class UpdateTosVersionDto {
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsString() @MaxLength(500) changeNote?: string;
  @IsOptional() effectiveAt?: string;
  @IsOptional() @IsBoolean() requiresRe?: boolean;
}

@Injectable()
export class PayTosService {
  constructor(private readonly prisma: PrismaService) {}

  private hashContent(content: string): string {
    return createHash('sha256').update(content, 'utf8').digest('hex');
  }

  // ─── 公開用 ─────────────────────────────────────────────────────────────────

  async getCurrentVersion() {
    const v = await (this.prisma.payTosVersion as any).findFirst({
      where: { isCurrent: true, status: 'PUBLISHED' },
    });
    return v ?? null;
  }

  async getVersionByIdOrVersion(idOrVersion: string) {
    const v = await (this.prisma.payTosVersion as any).findFirst({
      where: { OR: [{ id: idOrVersion }, { version: idOrVersion }] },
    });
    if (!v) throw new NotFoundException('規約バージョンが見つかりません');
    return v;
  }

  async listPublishedVersions() {
    return (this.prisma.payTosVersion as any).findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { effectiveAt: 'desc' },
      select: { id: true, version: true, title: true, isCurrent: true, effectiveAt: true, changeNote: true },
    });
  }

  // ─── 同意記録 ───────────────────────────────────────────────────────────────

  async getConsentStatus(tenantId: string): Promise<{
    hasConsented: boolean;
    version: string | null;
    agreedAt: string | null;
    requiresRe: boolean;
  }> {
    const current = await (this.prisma.payTosVersion as any).findFirst({
      where: { isCurrent: true, status: 'PUBLISHED' },
    });
    if (!current) {
      return { hasConsented: false, version: null, agreedAt: null, requiresRe: false };
    }
    const consent = await (this.prisma.payTosConsent as any).findUnique({
      where: { tenantId_tosVersionId: { tenantId, tosVersionId: current.id } },
    });
    return {
      hasConsented: !!consent,
      version: current.version,
      agreedAt: consent?.agreedAt?.toISOString() ?? null,
      requiresRe: !consent && current.requiresRe,
    };
  }

  async recordConsent(
    tenantId: string,
    adminAccountId: string,
    adminEmail: string,
    dto: RecordConsentDto,
  ) {
    // 全チェック必須
    if (!dto.consentTerms || !dto.consentExternal || !dto.consentRisk || !dto.consentFee) {
      throw new BadRequestException('すべての同意項目にチェックが必要です');
    }

    // 規約バージョン存在確認（PUBLISHED のみ同意可能）
    const tos = await (this.prisma.payTosVersion as any).findFirst({
      where: { id: dto.tosVersionId, status: 'PUBLISHED' },
    });
    if (!tos) throw new BadRequestException('有効な規約バージョンが見つかりません');

    // 現行バージョンへの同意であることを確認
    if (!tos.isCurrent) {
      throw new BadRequestException('現行バージョン以外への同意は受け付けていません');
    }

    // 冪等: 同一テナント×同一バージョンは既存レコードを返す
    const existing = await (this.prisma.payTosConsent as any).findUnique({
      where: { tenantId_tosVersionId: { tenantId, tosVersionId: dto.tosVersionId } },
    });
    if (existing) {
      return { consentId: existing.id, agreedAt: existing.agreedAt.toISOString(), alreadyConsented: true };
    }

    const consent = await (this.prisma.payTosConsent as any).create({
      data: {
        tenantId,
        adminAccountId,
        adminEmail,
        tosVersionId: dto.tosVersionId,
        consentTerms: dto.consentTerms,
        consentExternal: dto.consentExternal,
        consentRisk: dto.consentRisk,
        consentFee: dto.consentFee,
      },
    });
    return { consentId: consent.id, agreedAt: consent.agreedAt.toISOString(), alreadyConsented: false };
  }

  async hasConsentedToCurrent(tenantId: string): Promise<boolean> {
    const current = await (this.prisma.payTosVersion as any).findFirst({
      where: { isCurrent: true, status: 'PUBLISHED' },
    });
    if (!current) return false;
    const consent = await (this.prisma.payTosConsent as any).findUnique({
      where: { tenantId_tosVersionId: { tenantId, tosVersionId: current.id } },
    });
    return !!consent;
  }

  // 新規Stripe連携前の同意チェック（現行規約なし = 利用開始準備中）
  async requireConsentForNewConnection(tenantId: string): Promise<void> {
    const current = await this.getCurrentVersion();
    if (!current) {
      throw new ForbiddenException(
        '現在、COMIU PAYの利用開始準備中です。現行の利用規約が設定されるまで、新規のStripe連携はできません。',
      );
    }
    const consent = await (this.prisma.payTosConsent as any).findUnique({
      where: { tenantId_tosVersionId: { tenantId, tosVersionId: current.id } },
    });
    if (!consent) {
      throw new ForbiddenException('COMIU PAY利用規約への同意が必要です');
    }
  }

  // ─── スーパー管理: 規約バージョン管理 ────────────────────────────────────

  async listAllVersions() {
    return (this.prisma.payTosVersion as any).findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, version: true, title: true, status: true,
        isCurrent: true, requiresRe: true, effectiveAt: true, changeNote: true,
        createdAt: true, updatedAt: true,
        _count: { select: { consents: true } },
      },
    });
  }

  async getVersionDetail(id: string) {
    const v = await (this.prisma.payTosVersion as any).findUnique({
      where: { id },
      include: { _count: { select: { consents: true } } },
    });
    if (!v) throw new NotFoundException('規約バージョンが見つかりません');
    return v;
  }

  async createVersion(dto: CreateTosVersionDto) {
    // バージョン番号重複チェック
    const dup = await (this.prisma.payTosVersion as any).findUnique({ where: { version: dto.version } });
    if (dup) throw new ConflictException(`バージョン ${dto.version} は既に存在します`);

    const contentHash = this.hashContent(dto.content);
    return (this.prisma.payTosVersion as any).create({
      data: {
        version: dto.version,
        title: dto.title,
        content: dto.content,
        contentHash,
        status: 'DRAFT',
        isCurrent: false,
        requiresRe: false,
        effectiveAt: dto.effectiveAt ? new Date(dto.effectiveAt) : null,
        changeNote: dto.changeNote ?? null,
      },
    });
  }

  async updateDraftVersion(id: string, dto: UpdateTosVersionDto) {
    const v = await (this.prisma.payTosVersion as any).findUnique({ where: { id } });
    if (!v) throw new NotFoundException('規約バージョンが見つかりません');
    // 公開済みは編集禁止
    if (v.status === 'PUBLISHED') {
      throw new ForbiddenException('公開済み規約は編集できません。新バージョンを作成してください');
    }
    const updateData: Record<string, unknown> = {};
    if (dto.title !== undefined) updateData.title = dto.title;
    if (dto.changeNote !== undefined) updateData.changeNote = dto.changeNote;
    if (dto.requiresRe !== undefined) updateData.requiresRe = dto.requiresRe;
    if (dto.effectiveAt !== undefined) updateData.effectiveAt = dto.effectiveAt ? new Date(dto.effectiveAt) : null;
    if (dto.content !== undefined) {
      updateData.content = dto.content;
      updateData.contentHash = this.hashContent(dto.content);
    }
    return (this.prisma.payTosVersion as any).update({ where: { id }, data: updateData });
  }

  // 現行バージョン切替（トランザクション内で旧をfalse→新をtrue）
  async setCurrentVersion(id: string) {
    const v = await (this.prisma.payTosVersion as any).findUnique({ where: { id } });
    if (!v) throw new NotFoundException('規約バージョンが見つかりません');
    if (v.status !== 'PUBLISHED') throw new BadRequestException('公開済み規約のみ現行に設定できます');

    return this.prisma.$transaction(async (tx) => {
      // 旧現行をfalseに
      await (tx.payTosVersion as any).updateMany({
        where: { isCurrent: true },
        data: { isCurrent: false },
      });
      // 新現行をtrue
      return (tx.payTosVersion as any).update({
        where: { id },
        data: { isCurrent: true },
      });
    });
  }

  async publishVersion(id: string) {
    const v = await (this.prisma.payTosVersion as any).findUnique({ where: { id } });
    if (!v) throw new NotFoundException('規約バージョンが見つかりません');
    if (v.status === 'PUBLISHED') throw new ConflictException('既に公開済みです');
    // 公開後は content を変更不可にするためステータスを PUBLISHED に
    return (this.prisma.payTosVersion as any).update({
      where: { id },
      data: { status: 'PUBLISHED' },
    });
  }

  // ─── スーパー管理: 同意状況 ───────────────────────────────────────────────

  async listTenantConsents(tenantId: string) {
    return (this.prisma.payTosConsent as any).findMany({
      where: { tenantId },
      orderBy: { agreedAt: 'desc' },
      include: {
        tosVersion: { select: { version: true, title: true } },
      },
    });
  }

  async listAllConsents(limit = 100) {
    return (this.prisma.payTosConsent as any).findMany({
      orderBy: { agreedAt: 'desc' },
      take: limit,
      include: {
        tosVersion: { select: { version: true, title: true } },
      },
    });
  }

  // 公開済み規約の再同意フラグのみ更新（contentHashは変えないため PUBLISHED でも可）
  async setRequiresRe(id: string, requiresRe: boolean) {
    const v = await (this.prisma.payTosVersion as any).findUnique({ where: { id } });
    if (!v) throw new NotFoundException('規約バージョンが見つかりません');
    return (this.prisma.payTosVersion as any).update({ where: { id }, data: { requiresRe } });
  }

  // 現行バージョンへの同意状況
  async getConsentOverview() {
    const current = await (this.prisma.payTosVersion as any).findFirst({
      where: { isCurrent: true, status: 'PUBLISHED' },
    });
    if (!current) return {
      currentVersion: null,
      consentedCount: 0,
      requireReconsentNeeded: false,
      recentConsents: [],
    };

    const consents = await (this.prisma.payTosConsent as any).findMany({
      where: { tosVersionId: current.id },
      orderBy: { agreedAt: 'desc' },
      take: 100,
      select: {
        tenantId: true, adminEmail: true, agreedAt: true,
        tosVersion: { select: { version: true, title: true } },
      },
    });
    return {
      currentVersion: {
        id: current.id,
        version: current.version,
        title: current.title,
        requiresRe: current.requiresRe,
        effectiveAt: current.effectiveAt,
        contentHash: current.contentHash,
      },
      consentedCount: consents.length,
      requireReconsentNeeded: current.requiresRe,
      recentConsents: consents.map((c: any) => ({
        tenantId: c.tenantId,
        adminEmail: c.adminEmail,
        agreedAt: c.agreedAt,
        tosVersion: c.tosVersion,
      })),
    };
  }
}
