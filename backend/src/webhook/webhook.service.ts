import { Injectable, Logger } from '@nestjs/common';
import { EventStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  // LINE リトライ重複防止: webhookEventId をメモリに保持（最大10,000件）
  private readonly processedWebhookEventIds = new Set<string>();

  constructor(
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
  ) {}

  async handleWebhook(tenantId: string, body: any): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) {
      this.logger.warn(`Tenant not found: ${tenantId}`);
      return;
    }

    const events: any[] = body?.events ?? [];
    this.logger.debug(
      `Handling webhook events for tenant=${tenantId}, count=${events.length}`,
    );

    for (const event of events) {
      try {
        // Webhook重複受信防止（LINE リトライ対策）
        const webhookEventId = event.webhookEventId as string | undefined;
        if (webhookEventId) {
          if (this.processedWebhookEventIds.has(webhookEventId)) {
            this.logger.debug(`Duplicate webhook event skipped: ${webhookEventId}`);
            continue;
          }
          this.processedWebhookEventIds.add(webhookEventId);
          if (this.processedWebhookEventIds.size > 10000) {
            const first = this.processedWebhookEventIds.values().next().value as string;
            this.processedWebhookEventIds.delete(first);
          }
        }

        this.logger.debug(
          `Webhook event: type=${event.type} sourceType=${event.source?.type}`,
        );
        if (event.type === 'follow' && event.source.type === 'user') {
          const lineUserId = event.source.userId;
          const replyToken = event.replyToken as string | undefined;
          // 友だち追加 → 参加者テーブルに登録（まだ名前などは未入力）
          await this.prisma.member.upsert({
            where: { tenantId_lineUserId: { tenantId, lineUserId } },
            create: { tenantId, lineUserId },
            update: {},
          });
          this.logger.log(`Follower registered: ${lineUserId}`);

          // FONE限定: 友だち追加カード送信（新規・再フォロー・ブロック解除すべて対象）
          if (tenant.code === '45801967') {
            await this.sendFollowGreetingCard(tenant, lineUserId, replyToken);
          }
        } else {
          // 未処理イベントはデバッグログに出す
          this.logger.debug(
            `Unhandled webhook event for tenant=${tenantId}: ${JSON.stringify({ type: event.type, source: event.source })}`,
          );
        }
      } catch (err) {
        this.logger.error(`Failed to process webhook event: ${err}`);
      }
    }
  }

  private async sendFollowGreetingCard(
    tenant: { id: string; name: string; code: string | null; lineChannelAccessToken: string | null },
    lineUserId: string,
    replyToken?: string,
  ): Promise<void> {
    try {
      const now = new Date();
      const featuredEvent = await this.prisma.event.findFirst({
        where: {
          tenantId: tenant.id,
          followFlexEnabled: true,
          status: EventStatus.open,
          heldAt: { gt: now },
        },
        orderBy: { heldAt: 'asc' },
      });
      if (!featuredEvent) {
        this.logger.log(`友だち追加カード: 対象イベントなし(FONE) → 送信スキップ`);
        return;
      }

      const frontendUrl = process.env.FRONTEND_URL ?? 'https://comiu.link';
      const msgDetails = {
        endAt: featuredEvent.endAt,
        locationUrl: featuredEvent.locationUrl,
        priceMale: featuredEvent.priceMale,
        priceFemale: featuredEvent.priceFemale,
        imageUrl: featuredEvent.imageUrl,
        description: featuredEvent.description,
        liffEventUrl: `${frontendUrl}/e/${tenant.code}/${featuredEvent.id}`,
        liffListUrl: `${frontendUrl}/e/${tenant.code}`,
        replyToken,
      };

      await this.lineMessaging.sendFollowGreetingFlex(
        tenant.lineChannelAccessToken ?? '',
        lineUserId,
        tenant.name,
        featuredEvent.title,
        featuredEvent.heldAt,
        featuredEvent.location,
        featuredEvent.price,
        msgDetails,
      );
      this.logger.log(`友だち追加カード送信完了 eventId=${featuredEvent.id} to=${lineUserId}`);
    } catch (err) {
      // 送信失敗がメンバー登録に影響しないよう握りつぶす
      this.logger.error(`友だち追加カード送信失敗 to=${lineUserId}: ${err}`);
    }
  }
}
