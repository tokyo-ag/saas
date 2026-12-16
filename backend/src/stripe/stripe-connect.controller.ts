import {
  Controller, Post, Get, UseGuards, Req, Res, Query,
  BadRequestException, ConflictException, InternalServerErrorException, Logger,
  ForbiddenException, Body,
} from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { Response } from 'express';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from '../auth/admin.guard';
import { TenantId } from '../auth/tenant-id.decorator';
import { PayTosService, RecordConsentDto } from '../pay-tos/pay-tos.service';

@Controller('stripe-connect')
export class StripeConnectController {
  private readonly logger = new Logger(StripeConnectController.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
    private readonly payTos: PayTosService,
  ) {}

  private getSigningSecret(): string {
    const secret = process.env.STRIPE_CONNECT_SECRET_KEY;
    if (!secret) throw new InternalServerErrorException('STRIPE_CONNECT_SECRET_KEY が未設定です');
    return secret;
  }

  private async buildState(tenantId: string, adminAccountId: string): Promise<string> {
    const secret = this.getSigningSecret();
    const nonce = randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 60分有効

    // 期限切れ・使用済みstateを定期削除
    await (this.prisma.oAuthState as any).deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { usedAt: { not: null } },
        ],
      },
    }).catch(() => {}); // 削除失敗は無視（非クリティカル）

    await (this.prisma.oAuthState as any).create({
      data: { nonce, tenantId, adminAccountId, expiresAt },
    });

    const exp = expiresAt.getTime();
    const payload = `${tenantId}:${adminAccountId}:${nonce}:${exp}`;
    const sig = createHmac('sha256', secret).update(payload).digest('hex');
    return Buffer.from(`${payload}:${sig}`).toString('base64url');
  }

  private async verifyAndConsumeState(state: string): Promise<{ tenantId: string; adminAccountId: string }> {
    const secret = this.getSigningSecret();
    let decoded: string;
    try {
      decoded = Buffer.from(state, 'base64url').toString('utf8');
    } catch {
      throw new BadRequestException('state が不正です');
    }

    // payload = tenantId:adminAccountId:nonce:exp:sig (5パーツ)
    const colonIdx = decoded.lastIndexOf(':');
    if (colonIdx < 0) throw new BadRequestException('state の形式が不正です');
    const payload = decoded.slice(0, colonIdx);
    const sig = decoded.slice(colonIdx + 1);
    const parts = payload.split(':');
    if (parts.length !== 4) throw new BadRequestException('state の形式が不正です');
    const [tenantId, adminAccountId, nonce, exp] = parts;

    // HMAC署名検証（タイミング攻撃防止）
    const expectedSig = createHmac('sha256', secret).update(payload).digest('hex');
    const sigBuf = Buffer.from(sig.padEnd(64, '0'), 'hex');
    const expectedBuf = Buffer.from(expectedSig, 'hex');
    const isValidLength = sig.length === expectedSig.length;
    const isValidSig = timingSafeEqual(sigBuf.slice(0, 32), expectedBuf.slice(0, 32));
    if (!isValidLength || !isValidSig) {
      throw new BadRequestException('state の署名が不正です');
    }

    if (Date.now() > Number(exp)) throw new BadRequestException('state の有効期限が切れています');

    // DB検索: nonce が存在するか確認
    const record = await (this.prisma.oAuthState as any).findUnique({ where: { nonce } });
    if (!record) throw new BadRequestException('state が無効です（再度連携ボタンを押してください）');
    if (record.usedAt) throw new BadRequestException('state は既に使用済みです');
    if (new Date() > record.expiresAt) throw new BadRequestException('state の有効期限が切れています');

    // 団体IDの照合（state改ざん防止）
    if (record.tenantId !== tenantId) throw new BadRequestException('state の団体紐付けが不正です');

    // 管理者IDの照合（管理者権限の再検証）
    if (record.adminAccountId !== adminAccountId) throw new BadRequestException('state の管理者紐付けが不正です');

    // 原子的に一回限り消費: usedAt が null の場合のみ更新
    const consumed = await (this.prisma.oAuthState as any).updateMany({
      where: { nonce, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count === 0) throw new BadRequestException('state は既に使用済みです（並行リクエスト）');

    return { tenantId, adminAccountId };
  }

  // ─── 同意記録 ───────────────────────────────────────────────────────────────

  @Post('consent')
  @UseGuards(AdminGuard)
  async recordConsent(
    @TenantId() tenantId: string,
    @Req() req: any,
    @Body() dto: RecordConsentDto,
  ) {
    const adminAccountId: string = req.user?.accountId ?? req.user?.sub ?? '';
    const adminEmail: string = req.user?.email ?? '';
    if (!adminAccountId) throw new ForbiddenException('管理者情報が取得できません');
    return this.payTos.recordConsent(tenantId, adminAccountId, adminEmail, dto);
  }

  @Get('consent/status')
  @UseGuards(AdminGuard)
  async getConsentStatus(@TenantId() tenantId: string) {
    return this.payTos.getConsentStatus(tenantId);
  }

  // ─── Express Account (新規作成) ─────────────────────────────────────────────

  @Post('onboard')
  @UseGuards(AdminGuard)
  async startOnboarding(@TenantId() tenantId: string, @Req() req: any) {
    // 新規連携前に現行規約への同意を確認（現行規約なし＝準備中、未同意＝同意が必要）
    await this.payTos.requireConsentForNewConnection(tenantId);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');

    let accountId = tenant.stripeAccountId;

    if (!accountId) {
      const account = await this.stripe.createConnectAccount(
        req.user?.email ?? '',
        tenantId,
      );
      accountId = account.id;

      // 別団体への重複紐付け防止
      const conflict = await this.prisma.tenant.findFirst({
        where: { stripeAccountId: accountId, NOT: { id: tenantId } },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException('このStripeアカウントは別の団体に既に連携されています');
      }

      // 並行実行防止: stripeAccountId が null の場合のみ原子的に更新
      const updated = await (this.prisma.tenant as any).updateMany({
        where: { id: tenantId, stripeAccountId: null },
        data: { stripeAccountId: accountId },
      });
      if (updated.count === 0) {
        // 別リクエストが先に設定済み → 最新値を使用
        const refreshed = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
        accountId = refreshed?.stripeAccountId ?? accountId;
      }
      // paymentMode は連携開始時点では変更しない（次フェーズで明示的に切替）
    }

    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
    const link = await this.stripe.createOnboardingLink(
      accountId,
      `${frontendUrl}/admin/settings/stripe/connect/return`,
      `${frontendUrl}/admin/settings/stripe/connect/refresh`,
    );

    return { url: link.url };
  }

  // ─── 連携状態 ───────────────────────────────────────────────────────────────

  @Get('status')
  @UseGuards(AdminGuard)
  async getStatus(@TenantId() tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');

    if (!tenant.stripeAccountId) {
      return {
        connected: false,
        chargesEnabled: false,
        payoutsEnabled: false,
        detailsSubmitted: false,
        requirementsDue: [],
        connectType: null,
        paymentMode: tenant.paymentMode,
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let account: any;
    try {
      const stripe = this.stripe.getConnectPlatformClient();
      account = await stripe.accounts.retrieve(tenant.stripeAccountId);
    } catch (err: unknown) {
      this.logger.error(`Stripe account retrieve failed for tenant ${tenantId}`, err);
      throw new InternalServerErrorException('Stripe連携状態の取得に失敗しました。しばらく経ってからお試しください。');
    }

    // 別団体への誤紐付け防止
    if (account.metadata?.tenantId && account.metadata.tenantId !== tenantId) {
      this.logger.warn(
        `Account metadata mismatch: account ${tenant.stripeAccountId} ` +
        `has tenantId ${account.metadata.tenantId}, requested by ${tenantId}`,
      );
      throw new BadRequestException('アカウントの紐付けが不正です');
    }

    const requirementsDue = [
      ...(account.requirements?.currently_due ?? []),
      ...(account.requirements?.past_due ?? []),
    ];

    const displayName =
      account.settings?.dashboard?.display_name ||
      account.business_profile?.name ||
      null;

    return {
      connected: true,
      chargesEnabled: account.charges_enabled ?? false,
      payoutsEnabled: account.payouts_enabled ?? false,
      detailsSubmitted: account.details_submitted ?? false,
      requirementsDue,
      displayName,
      connectType: account.type ?? null, // 'express' | 'standard' | 'custom'
      paymentMode: tenant.paymentMode,
      accountId: tenant.stripeAccountId,
    };
  }

  // ─── Standard Connect OAuth（既存Stripeアカウント連携） ─────────────────────

  @Get('oauth-url')
  @UseGuards(AdminGuard)
  async getOAuthUrl(@TenantId() tenantId: string, @Req() req: any) {
    // 新規連携前に現行規約への同意を確認（現行規約なし＝準備中、未同意＝同意が必要）
    await this.payTos.requireConsentForNewConnection(tenantId);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');

    const adminAccountId = req.user?.accountId ?? 'unknown';
    // グローバルプレフィックス /api を含む正確なコールバックURL
    const backendUrl = (process.env.BACKEND_URL ?? '').replace(/\/$/, '');
    if (!backendUrl) throw new InternalServerErrorException('BACKEND_URL が未設定です');
    const redirectUri = `${backendUrl}/api/stripe-connect/oauth/callback`;

    const state = await this.buildState(tenantId, adminAccountId);
    const url = this.stripe.buildOAuthAuthorizeUrl(state, redirectUri);
    return { url, redirectUri };
  }

  @Get('oauth/callback')
  async handleOAuthCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Res() res: Response,
  ) {
    const frontendUrl = (process.env.FRONTEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');
    const settingsUrl = `${frontendUrl}/admin/settings/stripe`;
    const returnUrl = `${frontendUrl}/admin/settings/stripe/connect/return`;

    // キャンセル（access_denied）→ 設定画面に戻る（エラー表示なし）
    if (error === 'access_denied') {
      this.logger.log('OAuth cancelled by user');
      return res.redirect(settingsUrl);
    }
    if (error) {
      this.logger.warn(`OAuth callback error: ${error}`);
      return res.redirect(`${settingsUrl}?oauth_error=1`);
    }

    // state検証と消費（一回限り、DB永続化）
    let tenantId: string;
    try {
      const verified = await this.verifyAndConsumeState(state);
      tenantId = verified.tenantId;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'unknown';
      this.logger.warn(`OAuth callback: invalid state - ${msg}`);
      return res.redirect(`${settingsUrl}?oauth_error=invalid_state`);
    }

    // テナント取得
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) {
      this.logger.error(`OAuth callback: tenant not found: ${tenantId}`);
      return res.redirect(`${settingsUrl}?oauth_error=1`);
    }

    // 既存stripeAccountIdの無断上書き防止
    if (tenant.stripeAccountId) {
      this.logger.warn(`OAuth: tenant ${tenantId} already connected, refusing overwrite`);
      return res.redirect(`${settingsUrl}?oauth_error=already_connected`);
    }

    // コード交換
    let accountId: string;
    try {
      accountId = await this.stripe.exchangeOAuthCode(code);
    } catch (err: unknown) {
      this.logger.error('OAuth code exchange failed', err);
      return res.redirect(`${settingsUrl}?oauth_error=1`);
    }

    // 別団体への重複紐付け防止
    const conflict = await this.prisma.tenant.findFirst({
      where: { stripeAccountId: accountId, NOT: { id: tenantId } },
      select: { id: true },
    });
    if (conflict) {
      this.logger.warn(`OAuth conflict: account ${accountId} already linked to another tenant`);
      return res.redirect(`${settingsUrl}?oauth_error=conflict`);
    }

    // 並行実行防止: stripeAccountId が null の場合のみ原子的に更新
    const updated = await (this.prisma.tenant as any).updateMany({
      where: { id: tenantId, stripeAccountId: null },
      data: { stripeAccountId: accountId },
    });
    if (updated.count === 0) {
      this.logger.warn(`OAuth: concurrent update for tenant ${tenantId}`);
      return res.redirect(`${settingsUrl}?oauth_error=already_connected`);
    }

    // paymentMode は変更しない
    this.logger.log(`OAuth connected: tenant ${tenantId} → account ${accountId}`);

    // paypayWanted=true の Pro テナントは PayPay capability を自動申請
    const tenantForPaypay = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { plan: true, paypayWanted: true },
    });
    if (tenantForPaypay?.plan === 'pro' && tenantForPaypay.paypayWanted) {
      this.stripe.requestPaypayCapability(accountId).catch((e) =>
        this.logger.warn(`PayPay capability request failed for ${accountId}: ${e}`),
      );
    }

    return res.redirect(returnUrl);
  }

  // ─── Connect決済の有効化 ────────────────────────────────────────────────────

  @Post('activate')
  @UseGuards(AdminGuard)
  async activate(@TenantId() tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');
    if (!tenant.stripeAccountId)
      throw new BadRequestException('Stripe連携が完了していません。先にStripeアカウントを連携してください。');

    if (tenant.paymentMode === 'connect')
      return { alreadyActive: true, paymentMode: 'connect' };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let account: any;
    try {
      account = await this.stripe.getConnectAccount(tenant.stripeAccountId);
    } catch (err: unknown) {
      this.logger.error(`Stripe account retrieve failed for activate: ${tenantId}`, err);
      throw new InternalServerErrorException('Stripeアカウントの状態確認に失敗しました。');
    }

    if (!account.charges_enabled || !account.payouts_enabled) {
      throw new BadRequestException(
        'Stripeアカウントの審査が完了していません。審査完了後に有効化できます。',
      );
    }

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { paymentMode: 'connect' },
    });

    this.logger.log(`Connect activated: tenant ${tenantId}`);
    return { success: true, paymentMode: 'connect' };
  }

  // ─── Express手続き再開 ─────────────────────────────────────────────────────

  @Post('refresh')
  @UseGuards(AdminGuard)
  async refreshOnboardingLink(@TenantId() tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant?.stripeAccountId) throw new BadRequestException('未連携');

    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
    const link = await this.stripe.createOnboardingLink(
      tenant.stripeAccountId,
      `${frontendUrl}/admin/settings/stripe/connect/return`,
      `${frontendUrl}/admin/settings/stripe/connect/refresh`,
    );

    return { url: link.url };
  }
}
