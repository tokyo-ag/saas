import { Module } from '@nestjs/common';
import { LineBlastService } from './line-blast.service';
import { LineBlastController } from './line-blast.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [LineBlastController],
  providers: [LineBlastService],
  exports: [LineBlastService],
})
export class LineBlastModule {}
