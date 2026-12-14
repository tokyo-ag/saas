import { Module } from '@nestjs/common';
import { StripeService } from './stripe.service';
import { SubscriptionCancelJobService } from './subscription-cancel-job.service';
import { SubscriptionCancelJobController } from './subscription-cancel-job.controller';
import { StripeWebhookController } from './stripe-webhook.controller';
import { StripeConnectController } from './stripe-connect.controller';
import { RefundController } from './refund.controller';
import { PaypayBackfillService } from './paypay-backfill.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AppFeeModule } from '../app-fee/app-fee.module';
import { PayTosModule } from '../pay-tos/pay-tos.module';

@Module({
  imports: [PrismaModule, AppFeeModule, PayTosModule],
  controllers: [StripeWebhookController, StripeConnectController, RefundController, SubscriptionCancelJobController],
  providers: [StripeService, PaypayBackfillService, SubscriptionCancelJobService],
  exports: [StripeService],
})
export class StripeModule {}
