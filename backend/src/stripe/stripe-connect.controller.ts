import { Controller, Post, Get, Query, UseGuards, Req, BadRequestException } from '@nestjs/common';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantId } from '../auth/tenant-id.decorator';

@Controller('stripe-connect')
export class StripeConnectController {
  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('onboard')
  @UseGuards(JwtAuthGuard)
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
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { stripeAccountId: accountId, paymentMode: 'connect' } as never,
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
  @UseGuards(JwtAuthGuard)
  async getStatus(@TenantId() tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new BadRequestException('テナントが見つかりません');

    if (!tenant.stripeAccountId) {
      return { connected: false, paymentMode: tenant.paymentMode };
    }

    const stripe = this.stripe.getPlatformClient();
    const account = await stripe.accounts.retrieve(tenant.stripeAccountId);
    const enabled = account.charges_enabled && account.payouts_enabled;

    return {
      connected: true,
      enabled,
      paymentMode: tenant.paymentMode,
      accountId: tenant.stripeAccountId,
    };
  }

  @Post('refresh')
  @UseGuards(JwtAuthGuard)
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
