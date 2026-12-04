import { Module } from '@nestjs/common';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionLiffController } from './subscription-liff.controller';
import { StripeModule } from '../stripe/stripe.module';
import { PrismaModule } from '../prisma/prisma.module';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [StripeModule, PrismaModule, JwtModule],
  controllers: [SubscriptionController, SubscriptionLiffController],
})
export class SubscriptionModule {}
