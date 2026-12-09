import { Injectable, Logger, Optional } from '@nestjs/common';
import { EventStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';
import { LineScenarioService } from '../line-scenario/line-scenario.service';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
    @Optional() private lineScenario: LineScenarioService,
  ) {}

  // DB永続化による重複防止（複数インスタンス・サーバー再起動対応）
  private async isDuplicateEvent(tenantId: string, webhookEventId: string): Promise<boolean> {
    try {
      await this.prisma.processedWebhookEvent.create({
        data: { id: webhookEventId, tenantId },
      });
      return false; // 新規イベント
    } catch {
      return true; // 既に処理済み（unique constraint violation）
    }
  }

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
        // Webhook重複受信防止（LINE リトライ対策・DB永続化）
        const webhookEventId = event.webhookEventId as string | undefined;
        if (webhookEventId) {
          const duplicate = await this.isDuplicateEvent(tenantId, webhookEventId);
          if (duplicate) {
            this.logger.debug(`Duplicate webhook event skipped: ${webhookEventId}`);
            continue;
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

          // LINEシナリオ: followトリガーを先に処理（replyTokenを優先使用）
          // replyTokenが消費された可能性がある場合はgreeting card送信を行わない
          // 例外スロー時もreplyTokenが使用済みの可能性があるためfalse_safeフラグで管理
          let scenarioAttempted = false; // シナリオ処理を試みたか（例外含む）
          let scenarioHandledFollow = false;
          if (tenant.lineChannelAccessToken && this.lineScenario) {
            try {
              scenarioAttempted = true;
              scenarioHandledFollow = await this.lineScenario.handleFollowEvent(
                tenantId, tenant.code ?? '', lineUserId,
                replyToken ?? '', tenant.lineChannelAccessToken,
              );
            } catch (scenarioErr) {
              // シナリオ処理中の例外: replyTokenが消費済みの可能性があるため
              // greeting card送信を行わず、エラーのみログに記録する
              this.logger.error(`handleFollowEvent failed: ${scenarioErr}`);
            }
          }
          // FONE限定: シナリオが一切試みられていない場合のみ友だち追加カード送信
          if (tenant.code === '45801967' && !scenarioAttempted && !scenarioHandledFollow) {
            await this.sendFollowGreetingCard(tenant, lineUserId, replyToken);
          }
        } else if (event.type === 'message' && event.message?.type === 'text' && event.source.type === 'user') {
          const lineUserId = event.source.userId as string;
          const text = event.message.text as string;
          const replyToken = event.replyToken as string;
          if (tenant.lineChannelAccessToken && this.lineScenario) {
            await this.lineScenario.handleIncomingMessage(
              tenantId, tenant.code ?? '', lineUserId, text, replyToken, tenant.lineChannelAccessToken,
            );
          } else {
            this.logger.debug(`Unhandled text message for tenant=${tenantId}: ${text.slice(0, 50)}`);
          }
        } else if (event.type === 'postback' && event.source.type === 'user') {
          const lineUserId = event.source.userId as string;
          let data = event.postback?.data as string;
          const replyToken = event.replyToken as string;
          // datetimepicker: data="date_pick:{nodeId}" + params.date="YYYY-MM-DD"
          // paramsの日付値をdataに付加してhandlePostbackEventへ渡す
          if (data?.startsWith('date_pick:') && event.postback?.params?.date) {
            data = event.postback.params.date as string;
          }
          if (tenant.lineChannelAccessToken && this.lineScenario) {
            await this.lineScenario.handlePostbackEvent(
              tenantId, tenant.code ?? '', lineUserId, data, replyToken, tenant.lineChannelAccessToken,
            );
          } else {
            this.logger.debug(`Unhandled postback for tenant=${tenantId}: ${data}`);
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
      const featuredEvents = await this.prisma.event.findMany({
        where: {
          tenantId: tenant.id,
          followFlexEnabled: true,
          status: EventStatus.open,
          heldAt: { gt: now },
        },
        orderBy: { heldAt: 'asc' },
        take: 5,
      });
      if (featuredEvents.length === 0) {
        this.logger.log(`友だち追加カード: 対象イベントなし(FONE) → 送信スキップ`);
        return;
      }

      const frontendUrl = process.env.FRONTEND_URL ?? 'https://comiu.link';
      const eventsPayload = featuredEvents.map((e) => ({
        title: e.title,
        heldAt: e.heldAt,
        location: e.location,
        price: e.price,
        details: {
          endAt: e.endAt,
          locationUrl: e.locationUrl,
          priceMale: e.priceMale,
          priceFemale: e.priceFemale,
          imageUrl: e.imageUrl,
          liffEventUrl: `${frontendUrl}/e/${tenant.code}/${e.id}`,
        },
      }));

      await this.lineMessaging.sendFollowGreetingFlexCarousel(
        tenant.lineChannelAccessToken ?? '',
        lineUserId,
        tenant.name,
        eventsPayload,
        replyToken,
      );
      this.logger.log(`友だち追加カード送信完了 ${featuredEvents.length}件 to=${lineUserId}`);
    } catch (err) {
      // 送信失敗がメンバー登録に影響しないよう握りつぶす
      this.logger.error(`友だち追加カード送信失敗 to=${lineUserId}: ${err}`);
    }
  }
}
