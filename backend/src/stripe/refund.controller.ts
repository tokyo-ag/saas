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
import { randomUUID } from 'crypto';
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

    // テナントのStripe設定を取得
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeAccountId: true, stripeSecretKey: true },
    });

    if (!tenant?.stripeAccountId && !tenant?.stripeSecretKey) {
      throw new InternalServerErrorException('Stripe設定が未完了です');
    }

    // Phase 3-C REFUND-01: Atomic lock + pre-insert to prevent concurrent over-refund.
    // REFUND-RETRY-01: Reuse an existing pending record (stripeRefundId=null) for the
    // same reservation+amount so the same Stripe idempotency key is retried, preventing
    // a double-refund on connection timeout recovery.
    let pendingRefundId: string;
    let alreadyRefunded: number;
    let isReusedPending = false;
    try {
      ({ pendingRefundId, alreadyRefunded, isReusedPending } = await this.prisma.$transaction(async (tx) => {
        // Lock the reservation row to serialize concurrent refund requests
        await tx.$executeRaw`SELECT id FROM reservations WHERE id = ${reservationId} AND tenant_id = ${tenantId} FOR UPDATE`;

        // Check for an existing unresolved pending record (connection-timeout recovery)
        const existing = await tx.$queryRaw<Array<{ id: string; amount: number }>>`
          SELECT id, amount FROM refunds
          WHERE reservation_id = ${reservationId} AND tenant_id = ${tenantId}
            AND stripe_refund_id IS NULL AND status = 'pending'
          ORDER BY created_at ASC
          LIMIT 1
        `;

        // Re-read previous refunds inside the lock (includes other pending records)
        const sumResult = await tx.$queryRaw<Array<{ total: number }>>`
          SELECT COALESCE(SUM(amount), 0)::int AS total FROM refunds
          WHERE reservation_id = ${reservationId}
        `;
        const lockedAlreadyRefunded = sumResult[0]?.total ?? 0;

        if (existing.length > 0 && existing[0].amount === amount) {
          // Reuse the existing pending record — same idempotency key retries safely
          return { pendingRefundId: existing[0].id, alreadyRefunded: lockedAlreadyRefunded - amount, isReusedPending: true };
        }

        const maxRefundable = (reservation.finalPrice ?? 0) - lockedAlreadyRefunded;
        if (amount > maxRefundable) {
          throw new BadRequestException(
            `返金額が上限を超えています。返金可能残額: ${maxRefundable}円（決済額: ${reservation.finalPrice ?? 0}円、返金済: ${lockedAlreadyRefunded}円）`,
          );
        }

        // Pre-insert pending record inside the lock so concurrent requests see it
        const newPendingId = randomUUID();
        await tx.$executeRaw`
          INSERT INTO refunds (id, reservation_id, tenant_id, amount, status, admin_account_id, created_at, updated_at)
          VALUES (${newPendingId}, ${reservationId}, ${tenantId}, ${amount}, 'pending', ${adminAccountId}, NOW(), NOW())
        `;

        return { pendingRefundId: newPendingId, alreadyRefunded: lockedAlreadyRefunded, isReusedPending: false };
      }));
    } catch (err: unknown) {
      if (err instanceof BadRequestException) throw err;
      throw err;
    }
    void isReusedPending;

    // 冪等性キー: pending record ID ベース（再試行時に同一Stripe返金を参照）
    const idempotencyKey = `refund-${pendingRefundId}`;

    let stripeRefund: { id: string; status: string };
    try {
      if (tenant.stripeAccountId) {
        stripeRefund = await this.stripe.createRefund(
          reservation.stripePaymentIntentId,
          amount,
          { stripeAccount: tenant.stripeAccountId, idempotencyKey },
        );
      } else {
        stripeRefund = await this.stripe.createRefund(
          reservation.stripePaymentIntentId,
          amount,
          { secretKey: tenant.stripeSecretKey!, idempotencyKey },
        );
      }
    } catch (err: unknown) {
      // Only release the pending record on explicit Stripe rejection (4xx).
      // On connection/timeout errors the call may have already succeeded on
      // Stripe's side, so we keep the pending record to block an over-refund.
      // Admin must reconcile pending rows with stripeRefundId=null manually.
      const isExplicitRejection =
        err instanceof Error &&
        (err.constructor.name === 'StripeInvalidRequestError' ||
          err.constructor.name === 'StripeCardError' ||
          err.constructor.name === 'StripePermissionError' ||
          err.constructor.name === 'StripeAuthenticationError');
      if (isExplicitRejection) {
        await (this.prisma.refund as any).delete({ where: { id: pendingRefundId } }).catch(() => {});
      }
      const msg = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(`Stripe返金エラー: ${msg}`);
    }

    // Application Fee比例返還（Connect: 返金額に対して元の手数料率で計算）
    let feeRefundAmount = 0;
    let feeRefundFailed = false;
    let stripeFeeRefundId: string | null = null;
    if (
      reservation.applicationFeeAmount &&
      reservation.applicationFeeAmount > 0 &&
      reservation.stripeApplicationFeeId &&
      reservation.finalPrice &&
      reservation.finalPrice > 0 &&
      tenant.stripeAccountId
    ) {
      feeRefundAmount = Math.floor(
        (amount / reservation.finalPrice) * reservation.applicationFeeAmount,
      );
      if (feeRefundAmount > 0) {
        const feeIdempotencyKey = `fee-refund-${pendingRefundId}`;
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
          feeRefundFailed = true;
          feeRefundAmount = 0;
        }
      }
    }

    // Update pending record with real Stripe refund ID
    try {
      const refund = await (this.prisma.refund as any).update({
        where: { id: pendingRefundId },
        data: {
          stripeRefundId: stripeRefund.id,
          reason: reason ?? null,
          status: stripeRefund.status,
          refundedAt: new Date(),
          feeRefundAmount: feeRefundAmount > 0 ? feeRefundAmount : null,
          feeRefundFailed: feeRefundFailed,
          stripeFeeRefundId: stripeFeeRefundId ?? null,
          updatedAt: new Date(),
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
