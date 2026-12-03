import { Controller, Post, Get, UseGuards, Req, BadRequestException } from '@nestjs/common';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from '../auth/admin.guard';
import { TenantId } from '../auth/tenant-id.decorator';

@Controller('stripe-connect')
export class StripeConnectController {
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
      const account = await this.stripe.createConnectAccount(
        req.user?.email ?? '',
        tenantId,
      );
      accountId = account.id;
      // paymentMode は連携開始時点では変更しない（完了後に別途変更）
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

    const stripe = this.stripe.getPlatformClient();
    const account = await stripe.accounts.retrieve(tenant.stripeAccountId);

    // 別団体への誤紐付け防止: アカウントのメタデータと照合
    if (account.metadata?.tenantId && account.metadata.tenantId !== tenantId) {
      throw new BadRequestException('アカウントの紐付けが不正です');
    }

    const requirementsDue = [
      ...(account.requirements?.currently_due ?? []),
      ...(account.requirements?.past_due ?? []),
    ];

    return {
      connected: true,
      chargesEnabled: account.charges_enabled ?? false,
      payoutsEnabled: account.payouts_enabled ?? false,
      detailsSubmitted: account.details_submitted ?? false,
      requirementsDue,
      paymentMode: tenant.paymentMode,
      accountId: tenant.stripeAccountId,
    };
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
