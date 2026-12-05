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
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import { IsString, IsNotEmpty, IsInt, Min, IsOptional } from 'class-validator';
import { StripeService } from './stripe.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminGuard } from '../auth/admin.guard';
import { TenantId } from '../auth/tenant-id.decorator';
import { AppFeeService } from '../app-fee/app-fee.service';

const AdminId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<{ user?: { sub: string } }>();
    return req.user?.sub ?? 'unknown';
  },
);

class CreateRefundDto {
  @IsString()
  @IsNotEmpty({ message: '予約IDは必須です' })
  reservationId!: string;

  @IsInt()
  @Min(1, { message: '返金額は1円以上である必要があります' })
  amount!: number;

  @IsString()
  @IsOptional()
  reason?: string;
}

@Controller('admin/refunds')
@UseGuards(AdminGuard)
export class RefundController {
  private readonly logger = new Logger(RefundController.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly prisma: PrismaService,
    private readonly appFee: AppFeeService,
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
    @AdminId() adminAccountId: string,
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
        applicationFeeAmount: true,
        stripeApplicationFeeId: true,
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

    // 返金可能残額チェック（過返金防止）
    const previousRefunds = await (this.prisma.refund as any).aggregate({
      where: { reservationId, tenantId },
      _sum: { amount: true },
    });
    const alreadyRefunded: number = previousRefunds._sum.amount ?? 0;
    const maxRefundable = (reservation.finalPrice ?? 0) - alreadyRefunded;
    if (amount > maxRefundable) {
      throw new BadRequestException(
        `返金額が上限を超えています。返金可能残額: ${maxRefundable}円（決済額: ${reservation.finalPrice ?? 0}円、返金済: ${alreadyRefunded}円）`,
      );
    }

    // テナントのStripe設定を取得
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true, stripeSecretKey: true },
    });

    // 冪等性キー: 同一リクエストの重複実行を防止
    const idempotencyKey = `refund-${reservationId}-${amount}-${alreadyRefunded}`;

    let stripeRefund: { id: string; status: string };
    try {
      if (tenant?.stripeAccountId) {
        stripeRefund = await this.stripe.createRefund(
          reservation.stripePaymentIntentId,
          amount,
          { stripeAccount: tenant.stripeAccountId, idempotencyKey },
        );
      } else if (tenant?.stripeSecretKey) {
        stripeRefund = await this.stripe.createRefund(
          reservation.stripePaymentIntentId,
          amount,
          { secretKey: tenant.stripeSecretKey, idempotencyKey },
        );
      } else {
        throw new InternalServerErrorException('Stripe設定が未完了です');
      }
    } catch (err: unknown) {
      if (err instanceof InternalServerErrorException) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(`Stripe返金エラー: ${msg}`);
    }

    // Application Fee比例返還（C: 返金額に対して元の手数料率で計算）
    let feeRefundAmount = 0;
    let stripeFeeRefundId: string | null = null;
    if (
      reservation.applicationFeeAmount &&
      reservation.applicationFeeAmount > 0 &&
      reservation.stripeApplicationFeeId &&
      reservation.finalPrice &&
      reservation.finalPrice > 0 &&
      tenant?.stripeAccountId
    ) {
      feeRefundAmount = Math.floor(
        (amount / reservation.finalPrice) * reservation.applicationFeeAmount,
      );
      if (feeRefundAmount > 0) {
        const feeIdempotencyKey = `fee-refund-${reservationId}-${amount}-${alreadyRefunded}`;
        try {
          const feeRefund = await this.stripe.createApplicationFeeRefund(
            reservation.stripeApplicationFeeId,
            feeRefundAmount,
            { idempotencyKey: feeIdempotencyKey },
          );
          stripeFeeRefundId = feeRefund.id;
          this.logger.log(
            `ApplicationFee refunded: ${feeRefund.id} amount=${feeRefundAmount}`,
          );
        } catch (err) {
          this.logger.error(`ApplicationFee refund failed — continuing without fee refund`, err);
          feeRefundAmount = 0;
        }
      }
    }

    // DB記録: stripeRefundId UNIQUE制約が並行リクエストの二重記録を防ぐ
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
          adminAccountId,
          feeRefundAmount: feeRefundAmount > 0 ? feeRefundAmount : null,
          stripeFeeRefundId: stripeFeeRefundId ?? null,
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
