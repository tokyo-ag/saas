import {
  Controller, Post, Get, UseGuards, Req, Res, Query,
  BadRequestException, ConflictException, InternalServerErrorException, Logger,
} from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { Response } from 'express';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from '../auth/admin.guard';
import { TenantId } from '../auth/tenant-id.decorator';

@Controller('stripe-connect')
export class StripeConnectController {
  private readonly logger = new Logger(StripeConnectController.name);

  // 一回限り使用のOAuth stateストア（nonce → {tenantId, accountId, exp}）
  // サーバー再起動で消えるため、再起動後は再取得が必要
  private readonly pendingOAuthStates = new Map<
    string,
    { tenantId: string; accountId: string; exp: number }
  >();

  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
  ) {}

  private getSigningSecret(): string {
    const secret = process.env.STRIPE_BILLING_SECRET_KEY;
    if (!secret) throw new InternalServerErrorException('STRIPE_BILLING_SECRET_KEY が未設定です');
    return secret;
  }

  private cleanupExpiredStates(): void {
    const now = Date.now();
    for (const [nonce, { exp }] of this.pendingOAuthStates) {
      if (now > exp) this.pendingOAuthStates.delete(nonce);
    }
  }

  private buildState(tenantId: string, accountId: string): string {
    const secret = this.getSigningSecret();
    const nonce = randomBytes(16).toString('hex');
    const exp = Date.now() + 10 * 60 * 1000; // 10分有効

    this.cleanupExpiredStates();
    this.pendingOAuthStates.set(nonce, { tenantId, accountId, exp });

    const payload = `${tenantId}:${accountId}:${nonce}:${exp}`;
    const sig = createHmac('sha256', secret).update(payload).digest('hex');
    return Buffer.from(`${payload}:${sig}`).toString('base64url');
  }

  private verifyAndConsumeState(state: string): { tenantId: string; accountId: string } {
    const secret = this.getSigningSecret();
    let decoded: string;
    try {
      decoded = Buffer.from(state, 'base64url').toString('utf8');
    } catch {
      throw new BadRequestException('state が不正です');
    }

    // payload = tenantId:accountId:nonce:exp:sig (5パーツ)
    const colonIdx = decoded.lastIndexOf(':');
    if (colonIdx < 0) throw new BadRequestException('state の形式が不正です');
    const payload = decoded.slice(0, colonIdx);
    const sig = decoded.slice(colonIdx + 1);
    const parts = payload.split(':');
    if (parts.length !== 4) throw new BadRequestException('state の形式が不正です');
    const [tenantId, accountId, nonce, exp] = parts;

    const expectedSig = createHmac('sha256', secret).update(payload).digest('hex');

    // タイミング攻撃防止
    const sigBuf = Buffer.from(sig.padEnd(64, '0'), 'hex');
    const expectedBuf = Buffer.from(expectedSig, 'hex');
    const isValidLength = sig.length === expectedSig.length;
    const isValidSig = timingSafeEqual(sigBuf.slice(0, 32), expectedBuf.slice(0, 32));
    if (!isValidLength || !isValidSig) {
      throw new BadRequestException('state の署名が不正です');
    }

    if (Date.now() > Number(exp)) throw new BadRequestException('state の有効期限が切れています');

    // 一回限り使用: 未登録 or 既に消費済みなら拒否
    const pending = this.pendingOAuthStates.get(nonce);
    if (!pending) throw new BadRequestException('state が既に使用済みか無効です（サーバー再起動後は再取得が必要）');

    // storeのtenantIdと一致するか確認（state改ざん防止）
    if (pending.tenantId !== tenantId) throw new BadRequestException('state の団体紐付けが不正です');

    // 消費（一回限り保証）
    this.pendingOAuthStates.delete(nonce);

    return { tenantId, accountId };
  }

  // ─── Express Account (新規作成) ─────────────────────────────────────────────

  @Post('onboard')
  @UseGuards(AdminGuard)
  async startOnboarding(@TenantId() tenantId: string, @Req() req: any) {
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
      const stripe = this.stripe.getPlatformClient();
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
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');

    const adminAccountId = req.user?.accountId ?? 'unknown';
    // グローバルプレフィックス /api を含む正確なコールバックURL
    const backendUrl = (process.env.BACKEND_URL ?? '').replace(/\/$/, '');
    if (!backendUrl) throw new InternalServerErrorException('BACKEND_URL が未設定です');
    const redirectUri = `${backendUrl}/api/stripe-connect/oauth/callback`;

    const state = this.buildState(tenantId, adminAccountId);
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

    // state検証と消費（一回限り）
    let tenantId: string;
    try {
      const verified = this.verifyAndConsumeState(state);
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
