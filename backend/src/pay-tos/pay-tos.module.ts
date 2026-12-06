import { Module } from '@nestjs/common';
import { PayTosService } from './pay-tos.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [PayTosService],
  exports: [PayTosService],
})
export class PayTosModule {}
