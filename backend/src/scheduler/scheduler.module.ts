import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { StripeModule } from '../stripe/stripe.module';

@Module({
  imports: [StripeModule],
  providers: [SchedulerService],
})
export class SchedulerModule {}
