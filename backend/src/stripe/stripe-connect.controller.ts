import { Controller, Post, Get, UseGuards, Req, Res, Query, BadRequestException, ConflictException, InternalServerErrorException, Logger } from '@nestjs/common';
import { createHmac, randomBytes } from 'crypto';
import type { Response } from 'express';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from '../auth/admin.guard';
import { TenantId } from '../auth/tenant-id.decorator';

@Controller('stripe-connect')
export class StripeConnectController {
  private readonly logger = new Logger(StripeConnectController.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('onboard')
  @UseGuards(AdminGuard)
  async startOnboarding(@TenantId() tenantId: string, @Req() req: any) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');

    let accountId = tenant.stripeAccountId;

    if (!accountId) {
      // 別団体への誤紐付け防止: 同じ stripeAccountId を持つ他テナントがいないか確認
      // （ここでは新規作成のみのため重複は起きないが、念のためUPSERT後に検証）
      const account = await this.stripe.createConnectAccount(
        req.user?.email ?? '',
        tenantId,
      );
      accountId = account.id;

      // 重複チェック: 同じ accountId を別テナントが既に持っていないか
      const conflict = await this.prisma.tenant.findFirst({
        where: { stripeAccountId: accountId, NOT: { id: tenantId } },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException('このStripeアカウントは別の団体に既に連携されています');
      }

      // paymentMode は連携開始時点では変更しない（完了・確認後に別途変更）
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { stripeAccountId: accountId } as never,
      });
    }

    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
    const link = await this.stripe.createOnboardingLink(
      accountId,
      `${frontendUrl}/admin/settings/stripe/connect/return`,
      `${frontendUrl}/admin/settings/stripe/connect/refresh`,
    );

    return { url: link.url };
  }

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
        paymentMode: tenant.paymentMode,
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let account: any;
    try {
      const stripe = this.stripe.getPlatformClient();
      account = await stripe.accounts.retrieve(tenant.stripeAccountId);
    } catch (err: unknown) {
      // Stripe API エラー時は「未連携」と誤認させず、明示的にエラーを返す
      this.logger.error(`Stripe account retrieve failed for tenant ${tenantId}`, err);
      throw new InternalServerErrorException('Stripe連携状態の取得に失敗しました。しばらく経ってからお試しください。');
    }

    // 別団体への誤紐付け防止: metadataがある場合のみ照合（ない場合はDB上の紐付けを信頼）
    if (account.metadata?.tenantId && account.metadata.tenantId !== tenantId) {
      this.logger.warn(`Account metadata mismatch: account ${tenant.stripeAccountId} has tenantId ${account.metadata.tenantId}, requested by ${tenantId}`);
      throw new BadRequestException('アカウントの紐付けが不正です');
    }

    const requirementsDue = [
      ...(account.requirements?.currently_due ?? []),
      ...(account.requirements?.past_due ?? []),
    ];

    const displayName =
      (account.settings as any)?.dashboard?.display_name ||
      (account as any).business_profile?.name ||
      null;

    return {
      connected: true,
      chargesEnabled: account.charges_enabled ?? false,
      payoutsEnabled: account.payouts_enabled ?? false,
      detailsSubmitted: account.details_submitted ?? false,
      requirementsDue,
      displayName,
      paymentMode: tenant.paymentMode,
      accountId: tenant.stripeAccountId,
    };
  }

  // ─── Standard Connect OAuth（既存Stripeアカウント連携） ─────────────────────

  private signState(tenantId: string): string {
    const secret = process.env.STRIPE_BILLING_SECRET_KEY ?? 'dev-secret';
    const nonce = randomBytes(16).toString('hex');
    const exp = Date.now() + 10 * 60 * 1000; // 10分有効
    const payload = `${tenantId}:${nonce}:${exp}`;
    const sig = createHmac('sha256', secret).update(payload).digest('hex');
    return Buffer.from(`${payload}:${sig}`).toString('base64url');
  }

  private verifyState(state: string): string {
    const secret = process.env.STRIPE_BILLING_SECRET_KEY ?? 'dev-secret';
    let decoded: string;
    try {
      decoded = Buffer.from(state, 'base64url').toString('utf8');
    } catch {
      throw new BadRequestException('state が不正です');
    }
    const parts = decoded.split(':');
    if (parts.length !== 4) throw new BadRequestException('state の形式が不正です');
    const [tenantId, nonce, exp, sig] = parts;
    const payload = `${tenantId}:${nonce}:${exp}`;
    const expected = createHmac('sha256', secret).update(payload).digest('hex');
    if (sig !== expected) throw new BadRequestException('state の署名が不正です');
    if (Date.now() > Number(exp)) throw new BadRequestException('state の有効期限が切れています');
    return tenantId;
  }

  @Get('oauth-url')
  @UseGuards(AdminGuard)
  async getOAuthUrl(@TenantId() tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');

    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
    const redirectUri = `${process.env.BACKEND_URL ?? frontendUrl}/stripe-connect/oauth/callback`;
    const state = this.signState(tenantId);
    const url = this.stripe.buildOAuthAuthorizeUrl(state, redirectUri);
    return { url };
  }

  @Get('oauth/callback')
  async handleOAuthCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Res() res: Response,
  ) {
    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
    const returnUrl = `${frontendUrl}/admin/settings/stripe/connect/return`;
    const errorUrl = `${frontendUrl}/admin/settings/stripe/connect/refresh?oauth_error=1`;

    if (error) {
      this.logger.warn(`OAuth callback error: ${error}`);
      return res.redirect(errorUrl);
    }

    let tenantId: string;
    try {
      tenantId = this.verifyState(state);
    } catch (err: unknown) {
      this.logger.warn('OAuth callback: invalid state', err);
      return res.redirect(errorUrl);
    }

    let accountId: string;
    try {
      accountId = await this.stripe.exchangeOAuthCode(code);
    } catch (err: unknown) {
      this.logger.error('OAuth code exchange failed', err);
      return res.redirect(errorUrl);
    }

    // 重複チェック: 同じ accountId を別テナントが既に持っていないか
    const conflict = await this.prisma.tenant.findFirst({
      where: { stripeAccountId: accountId, NOT: { id: tenantId } },
      select: { id: true },
    });
    if (conflict) {
      this.logger.warn(`OAuth conflict: account ${accountId} already linked to another tenant`);
      return res.redirect(`${frontendUrl}/admin/settings/stripe/connect/refresh?oauth_error=conflict`);
    }

    // paymentMode は変更しない（次フェーズで明示的に切替）
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { stripeAccountId: accountId } as never,
    });
    this.logger.log(`OAuth connected: tenant ${tenantId} → account ${accountId}`);

    return res.redirect(returnUrl);
  }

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
