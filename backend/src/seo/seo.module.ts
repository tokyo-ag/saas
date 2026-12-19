import { Module } from '@nestjs/common';
import { SeoPingService } from './seo-ping.service';

@Module({
  providers: [SeoPingService],
  exports: [SeoPingService],
})
export class SeoModule {}
