import { Module } from '@nestjs/common';
import { StripeService } from './stripe.service';
import { StripeWebhookController } from './stripe-webhook.controller';
import { StripeConnectController } from './stripe-connect.controller';
import { RefundController } from './refund.controller';
import { PaypayBackfillService } from './paypay-backfill.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AppFeeModule } from '../app-fee/app-fee.module';
import { PayTosModule } from '../pay-tos/pay-tos.module';

@Module({
  imports: [PrismaModule, AppFeeModule, PayTosModule],
  controllers: [StripeWebhookController, StripeConnectController, RefundController],
  providers: [StripeService, PaypayBackfillService],
  exports: [StripeService],
})
export class StripeModule {}
