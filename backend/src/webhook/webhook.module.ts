import { Module } from '@nestjs/common';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';
import { LineMessagingModule } from '../line-messaging/line-messaging.module';
import { LineScenarioModule } from '../line-scenario/line-scenario.module';

@Module({
  imports: [LineMessagingModule, LineScenarioModule],
  controllers: [WebhookController],
  providers: [WebhookService],
})
export class WebhookModule {}
