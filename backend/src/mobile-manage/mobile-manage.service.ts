import { Injectable, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import * as crypto from 'crypto';

@Injectable()
export class MobileManageService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private config: ConfigService,
  ) {}

  private getFrontendUrl(): string {
    return (this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000')
      .trim()
      .replace(/\/$/, '');
  }

  private buildLinkUrl(token: string): string {
    return `${this.getFrontendUrl()}/mobile-manage/${token}`;
  }

  private async getPublicPage(tenantId: string) {
    return this.prisma.publicPage.findFirst({
      where: { tenantId },
      select: { id: true, reserveSettings: true },
    });
  }


  private async getReserveActionStyle(tenantId: string): Promise<'comiu' | 'line'> {
    const page = await this.getPublicPage(tenantId);
    const rs = page?.reserveSettings as Record<string, unknown> | null;
    if (rs && typeof rs === 'object' && typeof rs.reserveActionStyle === 'string') {
      return rs.reserveActionStyle === 'line' ? 'line' : 'comiu';
    }
    return 'comiu';
  }

  private async setReserveActionStyle(tenantId: string, style: 'comiu' | 'line') {
    const page = await this.getPublicPage(tenantId);
    if (!page) return;
    const existing = (page.reserveSettings as Record<string, unknown> | null) ?? {};
    const newReserveSettings = { ...existing, reserveActionStyle: style };
    await this.prisma.publicPage.update({
      where: { id: page.id },
      data: { reserveSettings: newReserveSettings },
    });
  }

  async getSettings(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        mobileManageToken: true,
        mobileManageHideLevel: true,
        mobileManageHideLineNotify: true,
      },
    });
    if (!tenant) throw new NotFoundException('団体が見つかりません');
    return {
      linkUrl: tenant.mobileManageToken
        ? this.buildLinkUrl(tenant.mobileManageToken)
        : null,
      hideLevel: tenant.mobileManageHideLevel,
      hideLineNotify: tenant.mobileManageHideLineNotify,
      reserveActionStyle: await this.getReserveActionStyle(tenantId),
    };
  }

  async issueLink(tenantId: string) {
    const token = crypto.randomBytes(24).toString('hex');
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { mobileManageToken: token },
    });
    return { linkUrl: this.buildLinkUrl(token) };
  }

  async revokeLink(tenantId: string) {
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { mobileManageToken: null },
    });
    return { linkUrl: null };
  }

  async updateSettings(
    tenantId: string,
    dto: { hideLevel?: boolean; hideLineNotify?: boolean; reserveActionStyle?: 'comiu' | 'line' },
  ) {
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(dto.hideLevel !== undefined && { mobileManageHideLevel: dto.hideLevel }),
        ...(dto.hideLineNotify !== undefined && {
          mobileManageHideLineNotify: dto.hideLineNotify,
        }),
      },
    });
    if (dto.reserveActionStyle) {
      await this.setReserveActionStyle(tenantId, dto.reserveActionStyle);
    }
    return this.getSettings(tenantId);
  }

  async verify(token: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { mobileManageToken: token },
      select: {
        id: true,
        code: true,
        name: true,
        lineDisplayName: true,
        linePictureUrl: true,
        iconUrl: true,
        liffEventView: true,
        liffId: true,
        mobileManageHideLevel: true,
        mobileManageHideLineNotify: true,
        typeTags: true,
        activityTags: true,
        deletedAt: true,
        bannedAt: true,
      },
    });
    if (!tenant || tenant.deletedAt || tenant.bannedAt) {
      throw new NotFoundException('リンクが無効です');
    }
    const accessToken = this.jwtService.sign(
      { tenantId: tenant.id, scope: 'mobile-manage', token },
      { expiresIn: '3650d' },
    );
    return {
      accessToken,
      tenantCode: tenant.code ?? tenant.id,
      tenantName: tenant.name ?? tenant.lineDisplayName ?? '団体',
      tenantIcon: tenant.linePictureUrl ?? tenant.iconUrl ?? null,
      liffEventView: tenant.liffEventView,
      liffId: tenant.liffId,
      hideLevel: tenant.mobileManageHideLevel,
      hideLineNotify: tenant.mobileManageHideLineNotify,
      // ブログ投稿の保存にはタグが必須のため、団体種別・活動タグを
      // ここでまとめて渡しておき、モバイル版の記事作成で自動的に使う。
      tenantTags: [...new Set([...tenant.typeTags, ...tenant.activityTags])],
    };
  }
}
