import { Module } from '@nestjs/common';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionLiffController } from './subscription-liff.controller';
import { StripeModule } from '../stripe/stripe.module';
import { PrismaModule } from '../prisma/prisma.module';
import { AppFeeModule } from '../app-fee/app-fee.module';

@Module({
  imports: [StripeModule, PrismaModule, AppFeeModule],
  controllers: [SubscriptionController, SubscriptionLiffController],
})
export class SubscriptionModule {}
