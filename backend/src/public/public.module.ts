import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { BlogModule } from '../blog/blog.module';
import { EventSocialProofModule } from '../event-social-proof/event-social-proof.module';
import { CollabModule } from '../collab/collab.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { PayTosModule } from '../pay-tos/pay-tos.module';
import { StripeModule } from '../stripe/stripe.module';

@Module({
  imports: [
    PrismaModule,
    BlogModule,
    EventSocialProofModule,
    CollabModule,
    ReservationsModule,
    PayTosModule,
    StripeModule,
  ],
  controllers: [PublicController],
})
export class PublicModule {}
