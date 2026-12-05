import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CompetitorService } from './competitor.service';
import { CompetitorController } from './competitor.controller';
import { CompetitorPublicController } from './competitor-public.controller';

@Module({
  imports: [PrismaModule],
  controllers: [CompetitorController, CompetitorPublicController],
  providers: [CompetitorService],
  exports: [CompetitorService],
})
export class CompetitorModule {}
