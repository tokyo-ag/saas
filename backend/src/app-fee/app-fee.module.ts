import { Module } from '@nestjs/common';
import { AppFeeService } from './app-fee.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [AppFeeService],
  exports: [AppFeeService],
})
export class AppFeeModule {}
