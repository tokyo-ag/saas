import {
  Controller, Get, Post, Put, Delete, Body, Param,
  UseGuards, BadRequestException, NotFoundException, ForbiddenException,
  Logger, HttpCode,
} from '@nestjs/common';
import {
  IsString, IsNotEmpty, IsOptional, IsInt, Min, IsArray,
  IsBoolean, MaxLength, ValidateIf,
} from 'class-validator';
// ValidateIf is used for conditional validation of gender prices
import { StripeService } from '../stripe/stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from '../auth/admin.guard';
import { TenantId } from '../auth/tenant-id.decorator';

class CreatePlanDto {
  @IsString()
  @IsNotEmpty({ message: 'プラン名は必須です' })
  @MaxLength(100)
  name!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(100, { message: '月額料金は100円以上で設定してください' })
  @IsOptional()
  monthlyPrice?: number;

  @IsInt()
  @Min(100)
  @IsOptional()
  @ValidateIf(o => o.monthlyPriceMale !== null)
  monthlyPriceMale?: number | null;

  @IsInt()
  @Min(100)
  @IsOptional()
  @ValidateIf(o => o.monthlyPriceFemale !== null)
  monthlyPriceFemale?: number | null;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  features?: string[];
}

class UpdatePlanDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  features?: string[];

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

@Controller('admin/subscriptions')
@UseGuards(AdminGuard)
export class SubscriptionController {
  private readonly logger = new Logger(SubscriptionController.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
  ) {}

  private async assertPro(tenantId: string): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: true } });
    if (tenant?.plan === 'free' || !tenant?.plan) {
      throw new ForbiddenException('サブスクリプション機能はPROプランでご利用いただけます');
    }
  }

  // ─── プラン一覧 ────────────────────────────────────────────────────────────

  @Get('plans')
  async listPlans(@TenantId() tenantId: string) {
    await this.assertPro(tenantId);
    const plans = await this.prisma.subscriptionPlan.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { subscriptions: { where: { status: 'active' } } } } },
    });
    return plans.map(p => ({
      id: p.id,
      name: p.name,
      description: p.description,
      monthlyPrice: p.monthlyPrice,
      monthlyPriceMale: p.monthlyPriceMale,
      monthlyPriceFemale: p.monthlyPriceFemale,
      features: p.features,
      active: p.active,
      stripeProductId: p.stripeProductId,
      stripePriceId: p.stripePriceId,
      stripePriceIdMale: p.stripePriceIdMale,
      stripePriceIdFemale: p.stripePriceIdFemale,
      activeSubscriberCount: p._count.subscriptions,
    }));
  }

  // ─── プラン作成 ────────────────────────────────────────────────────────────

  @Post('plans')
  async createPlan(
    @TenantId() tenantId: string,
    @Body() dto: CreatePlanDto,
  ) {
    if (!dto.name?.trim()) throw new BadRequestException('プラン名は必須です');

    const hasGenderPrice = dto.monthlyPriceMale != null || dto.monthlyPriceFemale != null;
    if (hasGenderPrice) {
      // 性別別料金モード
      if (dto.monthlyPriceMale == null || dto.monthlyPriceFemale == null)
        throw new BadRequestException('男女別料金を設定する場合は男性・女性の両方を入力してください');
      if (dto.monthlyPriceMale < 100 || dto.monthlyPriceFemale < 100)
        throw new BadRequestException('月額料金は100円以上で設定してください');
      if (dto.monthlyPriceMale % 100 !== 0 || dto.monthlyPriceFemale % 100 !== 0)
        throw new BadRequestException('月額料金は100円単位で設定してください');
    } else {
      if (!dto.monthlyPrice || dto.monthlyPrice < 100)
        throw new BadRequestException('月額料金は100円以上で設定してください');
      if (dto.monthlyPrice % 100 !== 0)
        throw new BadRequestException('月額料金は100円単位で設定してください');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true, paymentMode: true },
    });
    if (!tenant?.stripeAccountId || tenant.paymentMode !== 'connect')
      throw new BadRequestException('Connect決済が有効になっていません。先にConnect決済を有効化してください。');

    // Stripe上に Product と Price を作成
    const product = await this.stripe.createSubscriptionProduct(tenant.stripeAccountId, {
      name: dto.name.trim(),
      description: dto.description?.trim(),
    });

    let stripePriceId: string | null = null;
    let stripePriceIdMale: string | null = null;
    let stripePriceIdFemale: string | null = null;
    // display/MRR用の代表月額（性別別の場合は高い方）
    const representativePrice = hasGenderPrice
      ? Math.max(dto.monthlyPriceMale!, dto.monthlyPriceFemale!)
      : dto.monthlyPrice!;

    if (hasGenderPrice) {
      const [priceMale, priceFemale] = await Promise.all([
        this.stripe.createSubscriptionPrice(tenant.stripeAccountId, {
          productId: product.id,
          monthlyPrice: dto.monthlyPriceMale!,
        }),
        this.stripe.createSubscriptionPrice(tenant.stripeAccountId, {
          productId: product.id,
          monthlyPrice: dto.monthlyPriceFemale!,
        }),
      ]);
      stripePriceIdMale = priceMale.id;
      stripePriceIdFemale = priceFemale.id;
    } else {
      const price = await this.stripe.createSubscriptionPrice(tenant.stripeAccountId, {
        productId: product.id,
        monthlyPrice: dto.monthlyPrice!,
      });
      stripePriceId = price.id;
    }

    const plan = await this.prisma.subscriptionPlan.create({
      data: {
        tenantId,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        monthlyPrice: representativePrice,
        monthlyPriceMale: dto.monthlyPriceMale ?? null,
        monthlyPriceFemale: dto.monthlyPriceFemale ?? null,
        features: dto.features ?? [],
        stripeProductId: product.id,
        stripePriceId,
        stripePriceIdMale,
        stripePriceIdFemale,
      },
    });

    this.logger.log(`Plan created: tenant=${tenantId} plan=${plan.id}`);
    return plan;
  }

  // ─── プラン更新 ────────────────────────────────────────────────────────────

  @Put('plans/:id')
  async updatePlan(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdatePlanDto,
  ) {
    const plan = await this.prisma.subscriptionPlan.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!plan) throw new NotFoundException('プランが見つかりません');

    const updated = await this.prisma.subscriptionPlan.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() ?? null } : {}),
        ...(dto.features !== undefined ? { features: dto.features } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });
    return updated;
  }

  // ─── プラン削除（ソフトデリート） ─────────────────────────────────────────

  @Delete('plans/:id')
  @HttpCode(204)
  async deletePlan(
    @TenantId() tenantId: string,
    @Param('id') id: string,
  ) {
    const plan = await this.prisma.subscriptionPlan.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { _count: { select: { subscriptions: { where: { status: 'active' } } } } },
    });
    if (!plan) throw new NotFoundException('プランが見つかりません');
    if (plan._count.subscriptions > 0)
      throw new BadRequestException('有効な会員がいるプランは削除できません。先に会員を解約してください。');

    await this.prisma.subscriptionPlan.update({
      where: { id },
      data: { deletedAt: new Date(), active: false },
    });
  }

  // ─── 請求履歴 ─────────────────────────────────────────────────────────────

  @Get('invoices')
  async listInvoices(@TenantId() tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true },
    });
    if (!tenant?.stripeAccountId) return [];

    // COMIU管理下のサブスクリプションIDのみに絞り込む（他のStripe利用分を除外）
    const managedSubs = await this.prisma.memberSubscription.findMany({
      where: { tenantId, stripeSubscriptionId: { not: null } },
      select: { stripeSubscriptionId: true },
    });
    const managedSubIds = new Set(managedSubs.map(s => s.stripeSubscriptionId).filter(Boolean));

    const result = await this.stripe.listConnectInvoices(tenant.stripeAccountId);
    return result.data
      .filter(inv => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const subId: string | null = typeof (inv as any).subscription === 'string'
          ? (inv as any).subscription
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          : ((inv as any).subscription as { id?: string } | null)?.id ?? null;
        return subId && managedSubIds.has(subId);
      })
      .map(inv => ({
        id: inv.id,
        status: inv.status,
        amount_paid: inv.amount_paid,
        amount_due: inv.amount_due,
        currency: inv.currency,
        created: inv.created,
        period_end: inv.period_end,
        customer_email: inv.customer_email,
        hosted_invoice_url: inv.hosted_invoice_url,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        subscription: typeof (inv as any).subscription === 'string' ? (inv as any).subscription : ((inv as any).subscription as { id?: string } | null)?.id ?? null,
      }));
  }

  // ─── 会員サブスク一覧 ──────────────────────────────────────────────────────

  @Get('members')
  async listSubscribers(@TenantId() tenantId: string) {
    const subs = await this.prisma.memberSubscription.findMany({
      where: { tenantId },
      include: {
        member: { select: { lineDisplayName: true, name: true, gender: true } },
        plan: { select: { name: true, monthlyPrice: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return subs.map(s => ({
      id: s.id,
      memberId: s.memberId,
      memberName: s.member.name ?? s.member.lineDisplayName ?? '不明',
      memberGender: s.member.gender,
      planId: s.planId,
      planName: s.plan.name,
      monthlyPrice: s.plan.monthlyPrice,
      status: s.status,
      currentPeriodEnd: s.currentPeriodEnd,
      cancelledAt: s.cancelledAt,
      createdAt: s.createdAt,
    }));
  }
}
