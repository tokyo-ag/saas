import { randomUUID } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';
import { StripeService } from '../stripe/stripe.service';

// Stripeのチェックアウトセッションは既定で24時間後に失効する。
// checkout.session.expired Webhookで即時解放するのが基本だが、各団体が
// 自分のStripeダッシュボードで設定するWebhookがこのイベント種別を
// 購読していない場合に備え、Stripe側の失効より確実に後になるしきい値で
// 保険として解放する（支払済みの予約を誤ってキャンセルする競合は起きない）。
const ABANDONED_PAYMENT_HOURS = 25;

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
    private stripe: StripeService,
  ) {}

  // CANCEL_CHECK_RETRY_DELAYS[i] = minutes to wait before i-th retry (3B-02)
  private readonly CANCEL_CHECK_DELAYS = [5, 15, 30, 60];
  private readonly CANCEL_CHECK_MAX_RETRIES = 4;
  // 23h: conservative LINE Retry Key validity window (A6-04)
  private readonly LINE_RETRY_KEY_TTL_MS = 23 * 60 * 60 * 1000;

  // 1時間おきに実行：決済未完了のまま放置された予約を解放し、枠を空ける。
  // 3B-02: Stripe決済状態を確認してから取消判定する。
  @Cron(CronExpression.EVERY_HOUR)
  async releaseAbandonedPayments() {
    const cutoff = new Date(Date.now() - ABANDONED_PAYMENT_HOURS * 60 * 60 * 1000);
    const expired = await this.prisma.reservation.findMany({
      where: { status: ReservationStatus.waiting_payment, reservedAt: { lt: cutoff } },
      select: { id: true, tenantId: true, stripeCheckoutSessionId: true },
    });
    for (const r of expired) {
      await this.processExpiredReservation(r.id, r.tenantId, r.stripeCheckoutSessionId);
    }
  }

  // 毎5分実行：payment_confirming 保留予約の再試行 (3B-02)
  @Cron('*/5 * * * *')
  async retryPaymentConfirming() {
    const now = new Date();
    const pending = await this.prisma.reservation.findMany({
      where: {
        status: ReservationStatus.payment_confirming,
        cancelCheckRetryAt: { lte: now },
        cancelCheckRetryCount: { lt: this.CANCEL_CHECK_MAX_RETRIES },
      },
      select: { id: true, tenantId: true, stripeCheckoutSessionId: true },
    });
    for (const r of pending) {
      await this.processExpiredReservation(r.id, r.tenantId, r.stripeCheckoutSessionId, true);
    }
  }

  private async processExpiredReservation(
    reservationId: string,
    tenantId: string,
    sessionId: string | null,
    isRetry = false,
  ) {
    const now = new Date();
    const confirmingStatuses = [ReservationStatus.waiting_payment, ReservationStatus.payment_confirming];

    if (!sessionId) {
      await this.prisma.reservation.updateMany({
        where: { id: reservationId, status: { in: confirmingStatuses } },
        data: { status: ReservationStatus.cancelled, paymentStatus: 'expired' },
      });
      this.logger.log(`[3B-02] Cancelled (no session) res=${reservationId}`);
      return;
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { stripeSecretKey: true, stripeAccountId: true },
    });

    let session: { payment_status: string; status: string | null } | null = null;
    try {
      if (tenant?.stripeAccountId) {
        session = await this.stripe.retrieveCheckoutSessionConnect(tenant.stripeAccountId, sessionId);
      } else if (tenant?.stripeSecretKey) {
        session = await this.stripe.retrieveCheckoutSessionDirect(tenant.stripeSecretKey, sessionId);
      }
    } catch (err) {
      this.logger.warn(`[3B-02] Stripe retrieve failed res=${reservationId}: ${err}`);
    }

    if (!session) {
      await this.setPaymentConfirming(reservationId, now, isRetry);
      return;
    }

    if (session.payment_status === 'paid') {
      await this.prisma.reservation.updateMany({
        where: { id: reservationId, status: { in: confirmingStatuses } },
        data: { status: ReservationStatus.reserved, paymentStatus: 'paid', cancelCheckRetryAt: null },
      });
      this.logger.log(`[3B-02] Confirmed (session paid) res=${reservationId}`);
      return;
    }

    if (session.payment_status === 'unpaid' && (session.status === 'expired' || session.status === null)) {
      await this.prisma.reservation.updateMany({
        where: { id: reservationId, status: { in: confirmingStatuses } },
        data: { status: ReservationStatus.cancelled, paymentStatus: 'expired', cancelCheckRetryAt: null },
      });
      this.logger.log(`[3B-02] Cancelled (session expired) res=${reservationId}`);
      return;
    }

    await this.setPaymentConfirming(reservationId, now, isRetry);
  }

  private async setPaymentConfirming(reservationId: string, now: Date, isRetry: boolean) {
    const current = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      select: { cancelCheckRetryCount: true },
    });
    const retryCount = current?.cancelCheckRetryCount ?? 0;
    if (retryCount >= this.CANCEL_CHECK_MAX_RETRIES) {
      this.logger.warn(`[3B-02] Max retries — admin check required res=${reservationId}`);
      return;
    }
    const delayMin = this.CANCEL_CHECK_DELAYS[retryCount] ?? 60;
    await this.prisma.reservation.update({
      where: { id: reservationId },
      data: {
        status: ReservationStatus.payment_confirming,
        cancelCheckRetryAt: new Date(now.getTime() + delayMin * 60 * 1000),
        cancelCheckRetryCount: isRetry ? retryCount + 1 : retryCount,
      },
    });
    this.logger.log(`[3B-02] payment_confirming retry #${isRetry ? retryCount + 1 : retryCount} res=${reservationId}`);
  }

  // 毎分実行：リマインド送信が必要なイベントを探して送信
  @Cron(CronExpression.EVERY_MINUTE)
  async processReminders() {
    const now = new Date();

    const events = await this.prisma.event.findMany({
      where: {
        remindEnabled: true,
        remindAt: { lte: now },
        remindedAt: null,
      },
    });

    for (const event of events) {
      this.logger.log(`Sending reminders for event: ${event.title}`);

      const tenant = await this.prisma.tenant.findUnique({
        where: { id: event.tenantId },
      });
      if (!tenant?.lineChannelAccessToken) {
        // LINE未設定なら送信をスキップして済み扱いにする
        await this.prisma.event.update({
          where: { id: event.id },
          data: { remindedAt: now },
        });
        continue;
      }

      // 参加確定している予約者全員に送信
      const reservations = await this.prisma.reservation.findMany({
        where: {
          eventId: event.id,
          status: { in: ['reserved', 'attended'] },
        },
        include: { member: true },
      });

      for (const r of reservations) {
        if (r.member.lineUserId && tenant?.lineChannelAccessToken) {
          await this.lineMessaging.sendRemind(
            tenant.lineChannelAccessToken,
            r.member.lineUserId,
            event.title,
            event.heldAt,
            event.location,
            event.reminderMessageTemplate ?? tenant.reminderMessageTemplate,
            {
              endAt: event.endAt,
              locationUrl: event.locationUrl,
              price: event.price,
              priceMale: event.priceMale,
              priceFemale: event.priceFemale,
              description: event.description,
              descriptionMale: event.descriptionMale,
              descriptionFemale: event.descriptionFemale,
              maleDelayMinutes: event.maleDelayMinutes,
              gender: r.member.gender,
              includeDescriptionByDefault:
                !event.reminderMessageTemplate?.trim(),
              doorCollectionAmount:
                r.paymentMethod === 'door' ? r.doorCollectionAmount : null,
            },
          );
        }
      }

      // 送信完了時刻を記録（2重送信防止）
      await this.prisma.event.update({
        where: { id: event.id },
        data: { remindedAt: now },
      });

      this.logger.log(
        `Sent ${reservations.length} reminders for event: ${event.title}`,
      );
    }
  }

  // 毎分実行：口コミ自動回収メッセージ送信
  @Cron(CronExpression.EVERY_MINUTE)
  async processReviewCollect() {
    const now = new Date();
    // 直近7日以内に開催されたイベントを対象
    const windowStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const events = await this.prisma.event.findMany({
      where: { heldAt: { gt: windowStart, lte: now } },
      select: {
        id: true,
        tenantId: true,
        heldAt: true,
        reviewCollectEnabled: true,
        reviewCollectTiming: true,
        reviewCollectDelayMin: true,
        tenant: {
          select: {
            lineChannelAccessToken: true,
            reviewCollectEnabled: true,
            reviewCollectTiming: true,
            reviewCollectTemplate: true,
          },
        },
      },
    });

    for (const event of events) {
      // テナントまたはイベントで有効化されているか（イベント設定優先）
      const enabled =
        event.reviewCollectEnabled !== null
          ? event.reviewCollectEnabled
          : event.tenant.reviewCollectEnabled;
      if (!enabled) continue;
      if (!event.tenant.lineChannelAccessToken) continue;

      const timing = event.reviewCollectTiming ?? event.tenant.reviewCollectTiming ?? 'next_19';
      const scheduledAt = this.calcReviewScheduledAt(event.heldAt, timing, event.reviewCollectDelayMin);
      if (now < scheduledAt) continue;

      const reservations = await this.prisma.reservation.findMany({
        where: {
          eventId: event.id,
          status: { in: ['reserved', 'attended'] },
        },
        select: {
          id: true,
          member: { select: { lineUserId: true, lineMarketingConsent: true } },
        },
      });

      for (const r of reservations) {
        if (!r.member.lineUserId) continue;
        if (r.member.lineMarketingConsent === false) continue;

        const referenceId = r.id;

        // 送信済み・処理中チェック
        const existing = await this.prisma.lineNotificationLog.findUnique({
          where: {
            unique_line_notification: {
              tenantId: event.tenantId,
              type: 'review_collect',
              referenceId,
            },
          },
        });
        if (existing?.status === 'sent') continue;
        if (existing?.status === 'pending') continue; // 他インスタンスが処理中
        if (existing?.status === 'failed' && (existing.retryCount ?? 0) >= 3) continue;

        // 処理権取得（楽観ロック）
        let logId: string;
        if (existing) {
          // リトライ: status=failed → pending に変更
          const claimed = await this.prisma.lineNotificationLog.updateMany({
            where: {
              id: existing.id,
              status: 'failed',
              retryCount: existing.retryCount,
            },
            data: { status: 'pending' },
          });
          if (claimed.count === 0) continue;
          logId = existing.id;
        } else {
          // 新規: unique制約違反なら他インスタンスが先行
          try {
            const idSuffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
            const created = await this.prisma.lineNotificationLog.create({
              data: {
                id: idSuffix,
                tenantId: event.tenantId,
                lineUserId: r.member.lineUserId,
                type: 'review_collect',
                referenceId,
                eventId: event.id,
                status: 'pending',
                scheduledAt,
              },
            });
            logId = created.id;
          } catch {
            continue;
          }
        }

        const template =
          event.tenant.reviewCollectTemplate?.trim() ||
          'イベントへのご参加ありがとうございました！\nよろしければ口コミをお聞かせください。';

        try {
          await this.lineMessaging.sendPushMessage(
            event.tenant.lineChannelAccessToken,
            r.member.lineUserId,
            template,
          );
          await this.prisma.lineNotificationLog.update({
            where: { id: logId },
            data: { status: 'sent', sentAt: now },
          });
          this.logger.log(`[ReviewCollect] 送信成功 res=${r.id} event=${event.id}`);
        } catch (err) {
          const nextCount = (existing?.retryCount ?? 0) + 1;
          await this.prisma.lineNotificationLog.update({
            where: { id: logId },
            data: {
              status: nextCount >= 3 ? 'failed' : 'pending',
              errorReason: String(err).slice(0, 500),
              retryCount: nextCount,
            },
          });
          this.logger.warn(`[ReviewCollect] 送信失敗 res=${r.id}: ${err}`);
        }
      }
    }
  }

  private calcReviewScheduledAt(heldAt: Date, timing: string, delayMin?: number | null): Date {
    const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
    switch (timing) {
      case '1h':
        return new Date(heldAt.getTime() + 60 * 60 * 1000);
      case '3h':
        return new Date(heldAt.getTime() + 3 * 60 * 60 * 1000);
      case 'next_noon': {
        const heldAtJST = new Date(heldAt.getTime() + JST_OFFSET_MS);
        const dateStr = heldAtJST.toISOString().slice(0, 10);
        const noonUTC = new Date(`${dateStr}T03:00:00.000Z`); // 12:00 JST
        return noonUTC <= heldAt ? new Date(noonUTC.getTime() + 24 * 60 * 60 * 1000) : noonUTC;
      }
      case 'next_19': {
        const heldAtJST = new Date(heldAt.getTime() + JST_OFFSET_MS);
        const dateStr = heldAtJST.toISOString().slice(0, 10);
        const eveningUTC = new Date(`${dateStr}T10:00:00.000Z`); // 19:00 JST
        return eveningUTC <= heldAt ? new Date(eveningUTC.getTime() + 24 * 60 * 60 * 1000) : eveningUTC;
      }
      case 'custom':
        return new Date(heldAt.getTime() + (delayMin ?? 60) * 60 * 1000);
      default:
        return new Date(heldAt.getTime() + 23 * 60 * 60 * 1000);
    }
  }

  // 毎分実行：決済完了通知の失敗リトライ（最大3回、5分間隔）
  @Cron(CronExpression.EVERY_MINUTE)
  async retryPaymentNotifications() {
    const now = new Date();
    const MAX_RETRY = 3;

    const reservations = await this.prisma.reservation.findMany({
      where: {
        paymentNotifiedAt: null,
        paymentNotifyRetryAt: { lte: now },
        paymentNotifyRetryCount: { lt: MAX_RETRY },
        paymentNotifyFailedAt: null,
        paymentNotifyNeedsCheck: false,
      },
      include: {
        event: {
          select: {
            title: true,
            paymentNotifyEnabled: true,
            paymentNotifyTemplate: true,
          },
        },
        member: { select: { lineUserId: true } },
      },
    });

    for (const r of reservations) {
      if (!r.event.paymentNotifyEnabled) continue;

      const tenant = await this.prisma.tenant.findUnique({
        where: { id: r.tenantId },
        select: { lineChannelAccessToken: true },
      });
      if (!tenant?.lineChannelAccessToken || !r.member.lineUserId) continue;

      // アトミックな処理権取得: retryAt を楽観的ロックとして使用
      // 別レプリカが先に処理中の場合、retryAt が変化しているため count=0 になる
      const claimed = await this.prisma.reservation.updateMany({
        where: {
          id: r.id,
          paymentNotifiedAt: null,
          paymentNotifyRetryAt: r.paymentNotifyRetryAt,
          paymentNotifyFailedAt: null,
        },
        data: {
          // retryAt を60秒後に押し出して他インスタンスのクレームを防ぐ
          paymentNotifyRetryAt: new Date(now.getTime() + 60 * 1000),
        },
      });
      if (claimed.count === 0) {
        this.logger.log(`[RetryNotify] 他インスタンスが先に処理権取得 res=${r.id}`);
        continue;
      }

      // P2: Retry Key が未設定の場合は生成して永続化する（scheduler がwebhookの初回送信より先に実行された場合）
      let retryKey: string = (r as Record<string, unknown>).paymentNotifyRetryKey as string | undefined ?? '';
      if (!retryKey) {
        retryKey = randomUUID();
        await this.prisma.reservation.update({
          where: { id: r.id },
          data: {
            paymentNotifyRetryKey: retryKey,
            paymentNotifyRetryKeyCreatedAt: now,
          },
        });
      }

      // A6-04: Retry Key が23h超の場合は結果不明として管理者確認対象にする
      if (r.paymentNotifyRetryKeyCreatedAt) {
        const age = now.getTime() - r.paymentNotifyRetryKeyCreatedAt.getTime();
        if (age > this.LINE_RETRY_KEY_TTL_MS) {
          await this.prisma.reservation.update({
            where: { id: r.id },
            data: {
              paymentNotifyNeedsCheck: true,
              paymentNotifyRetryAt: null,
            },
          });
          this.logger.warn(`[A6-04] Retry Key 期限超過 — 管理者確認対象 res=${r.id}`);
          continue;
        }
      }

      try {
        await this.lineMessaging.sendPaymentComplete(
          tenant.lineChannelAccessToken,
          r.member.lineUserId,
          r.event.title,
          r.finalPrice ?? 0,
          r.event.paymentNotifyTemplate,
          retryKey,
        );
        await this.prisma.reservation.update({
          where: { id: r.id },
          data: { paymentNotifiedAt: now, paymentNotifyRetryAt: null, paymentNotifyNeedsCheck: false },
        });
        this.logger.log(`[RetryNotify] 送信成功 res=${r.id}`);
      } catch (err) {
        const nextCount = r.paymentNotifyRetryCount + 1;
        if (nextCount >= MAX_RETRY) {
          await this.prisma.reservation.update({
            where: { id: r.id },
            data: { paymentNotifyRetryCount: nextCount, paymentNotifyFailedAt: now },
          });
          this.logger.warn(`[RetryNotify] 最大リトライ到達 res=${r.id}`);
        } else {
          const nextRetryAt = new Date(now.getTime() + 5 * 60 * 1000);
          await this.prisma.reservation.update({
            where: { id: r.id },
            data: { paymentNotifyRetryCount: nextCount, paymentNotifyRetryAt: nextRetryAt },
          });
          this.logger.warn(`[RetryNotify] リトライ${nextCount}回目失敗 res=${r.id}`, err);
        }
      }
    }
  }

  // REFUND-03/04: 毎時実行 — pending返金をStripeと照合して状態同期する
  // 24時間以上前のpendingで stripeRefundId が未確定のものを管理者確認対象にする
  @Cron(CronExpression.EVERY_HOUR)
  async reconcilePendingRefunds() {
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const pending = await this.prisma.refund.findMany({
      where: { status: 'pending', stripeRefundId: null, createdAt: { lt: staleThreshold } },
      select: { id: true, tenantId: true, reservationId: true, amount: true },
    });

    for (const ref of pending) {
      this.logger.warn(
        `[REFUND-03] 24h超pending返金 — 管理者確認が必要 refundId=${ref.id} resId=${ref.reservationId}`,
      );
    }

    // stripeRefundId あり・status=pending → Stripe Retrieve で確認
    const unsynced = await this.prisma.refund.findMany({
      where: { status: 'pending', stripeRefundId: { not: null } },
      select: {
        id: true,
        tenantId: true,
        stripeRefundId: true,
        reservation: { select: { stripeCheckoutSessionId: true } },
      },
    });

    for (const ref of unsynced) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: ref.tenantId },
        select: { stripeSecretKey: true, stripeAccountId: true },
      });
      if (!tenant) continue;

      try {
        const stripeRefund = await this.stripe.retrieveRefund(
          tenant.stripeSecretKey ?? null,
          tenant.stripeAccountId ?? null,
          ref.stripeRefundId!,
        );
        if (stripeRefund?.status === 'succeeded') {
          await this.prisma.refund.update({
            where: { id: ref.id },
            data: { status: 'succeeded', refundedAt: now },
          });
          this.logger.log(`[REFUND-04] Stripe返金確認 → succeeded refundId=${ref.id}`);
        } else if (stripeRefund?.status === 'failed') {
          await this.prisma.refund.update({
            where: { id: ref.id },
            data: { status: 'failed' },
          });
          this.logger.warn(`[REFUND-04] Stripe返金失敗 refundId=${ref.id}`);
        }
      } catch (err) {
        this.logger.warn(`[REFUND-04] Stripe retrieve失敗 refundId=${ref.id}: ${err}`);
      }
    }
  }
}
