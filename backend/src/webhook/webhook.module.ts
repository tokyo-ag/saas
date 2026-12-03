import { Module } from '@nestjs/common';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';
import { LineMessagingModule } from '../line-messaging/line-messaging.module';

@Module({
  imports: [LineMessagingModule],
  controllers: [WebhookController],
  providers: [WebhookService],
})
export class WebhookModule {}
