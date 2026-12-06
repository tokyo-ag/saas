import { Module } from '@nestjs/common';
import { SuperadminController } from './superadmin.controller';
import { SuperadminService } from './superadmin.service';
import { AppFeeModule } from '../app-fee/app-fee.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PayTosModule } from '../pay-tos/pay-tos.module';

@Module({
  imports: [PrismaModule, AppFeeModule, PayTosModule],
  controllers: [SuperadminController],
  providers: [SuperadminService],
})
export class SuperadminModule {}
