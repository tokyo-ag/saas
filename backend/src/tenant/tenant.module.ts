import { Module } from '@nestjs/common';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AppFeeModule } from '../app-fee/app-fee.module';
import { StripeModule } from '../stripe/stripe.module';

@Module({
  imports: [PrismaModule, AppFeeModule, StripeModule],
  controllers: [TenantController],
  providers: [TenantService],
  exports: [TenantService],
})
export class TenantModule {}
