import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Logger,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from '../auth/admin.guard';
import { TenantId } from '../auth/tenant-id.decorator';

class CreateRefundDto {
  reservationId!: string;
  amount!: number;
  reason?: string;
}

@Controller('admin/refunds')
@UseGuards(AdminGuard)
export class RefundController {
  private readonly logger = new Logger(RefundController.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async listRefunds(@TenantId() tenantId: string) {
    const refunds = await (this.prisma.refund as any).findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      include: {
        reservation: {
          select: {
            id: true,
            stripePaymentIntentId: true,
            finalPrice: true,
            event: { select: { title: true, heldAt: true } },
            member: { select: { name: true } },
          },
        },
      },
      take: 100,
    });
    return refunds;
  }

  @Post()
  async createRefund(
    @TenantId() tenantId: string,
    @Body() dto: CreateRefundDto,
  ) {
    const { reservationId, amount, reason } = dto;

    // 予約の存在確認・テナント所属確認
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, tenantId },
      select: {
        id: true,
        stripePaymentIntentId: true,
        finalPrice: true,
        paidAt: true,
      },
    });
    if (!reservation) {
      throw new BadRequestException('予約が見つかりません');
    }
    if (!reservation.paidAt || !reservation.stripePaymentIntentId) {
      throw new BadRequestException('この予約には決済完了記録がありません');
    }
    if (!amount || amount <= 0) {
      throw new BadRequestException('返金額は1円以上である必要があります');
    }

    // テナントのStripe設定を取得
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true, stripeSecretKey: true },
    });

    let stripeRefund: { id: string; status: string };
    try {
      if (tenant?.stripeAccountId) {
        // Connect モード
        stripeRefund = await this.stripe.createRefund(
          reservation.stripePaymentIntentId,
          amount,
          { stripeAccount: tenant.stripeAccountId },
        );
      } else if (tenant?.stripeSecretKey) {
        // Direct モード
        stripeRefund = await this.stripe.createRefund(
          reservation.stripePaymentIntentId,
          amount,
          { secretKey: tenant.stripeSecretKey },
        );
      } else {
        throw new InternalServerErrorException('Stripe設定が未完了です');
      }
    } catch (err: unknown) {
      if (err instanceof InternalServerErrorException) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(`Stripe返金エラー: ${msg}`);
    }

    // 二重返金防止: stripe_refund_id UNIQUE制約
    try {
      const refund = await (this.prisma.refund as any).create({
        data: {
          reservationId,
          tenantId,
          stripeRefundId: stripeRefund.id,
          amount,
          reason: reason ?? null,
          status: stripeRefund.status,
          refundedAt: new Date(),
          adminAccountId: tenantId,
        },
      });
      this.logger.log(`Refund created: ${refund.id} stripe=${stripeRefund.id}`);
      return refund;
    } catch (err: unknown) {
      const prismaErr = err as { code?: string };
      if (prismaErr.code === 'P2002') {
        throw new ConflictException('この返金は既に処理済みです');
      }
      throw err;
    }
  }
}
