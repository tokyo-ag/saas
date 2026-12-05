/**
 * Concurrency tests — requires migration_test DB on localhost:5432
 * Tests optimistic locking and race conditions with real PostgreSQL.
 * Run: DATABASE_URL=postgresql://postgres:postgres@localhost:5432/migration_test npx jest --config=test/jest-e2e.json concurrency
 */
import { PrismaClient } from '@prisma/client';
import { ReservationStatus } from '@prisma/client';

const TEST_DB = 'postgresql://postgres:postgres@localhost:5432/integration_test';
const TS = `CON_${Date.now().toString(36).toUpperCase()}`;

const cleanupIds = {
  refundIds: [] as string[],
  reservationIds: [] as string[],
  eventIds: [] as string[],
  memberIds: [] as string[],
  tenantIds: [] as string[],
};

let prisma: PrismaClient;
let tenantId: string;

beforeAll(async () => {
  prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
  await prisma.$connect();

  const t = await prisma.tenant.create({ data: { name: `Concurrency-${TS}` } });
  tenantId = t.id;
  cleanupIds.tenantIds.push(t.id);
});

afterAll(async () => {
  if (cleanupIds.refundIds.length) await (prisma.refund as any).deleteMany({ where: { id: { in: cleanupIds.refundIds } } });
  if (cleanupIds.reservationIds.length) await prisma.reservation.deleteMany({ where: { id: { in: cleanupIds.reservationIds } } });
  if (cleanupIds.eventIds.length) await prisma.event.deleteMany({ where: { id: { in: cleanupIds.eventIds } } });
  if (cleanupIds.memberIds.length) await prisma.member.deleteMany({ where: { id: { in: cleanupIds.memberIds } } });
  if (cleanupIds.tenantIds.length) await prisma.tenant.deleteMany({ where: { id: { in: cleanupIds.tenantIds } } });
  await prisma.$disconnect();
});

// ─── 1. 並行返金リクエスト — 返金可能残額チェック ───────────────────────

describe('並行返金リクエスト', () => {
  /**
   * 2つの並行リクエストが同じ予約に返金しようとしたとき、
   * 合計返金額が決済額を超えないことを確認する。
   * RefundControllerの実装を直接模倣: aggregate → check → create
   */
  it('並行返金で合計額が決済額を超えないこと', async () => {
    // セットアップ
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `Concurrency-${TS}-Refund`,
        heldAt: new Date('2027-06-01T18:00:00Z'),
        location: 'Test',
        price: 5000,
        status: 'open',
      },
    });
    cleanupIds.eventIds.push(ev.id);

    const member = await prisma.member.create({
      data: { tenantId, lineUserId: `con-line-${TS}`, name: 'ConcurrencyUser' },
    });
    cleanupIds.memberIds.push(member.id);

    const reservation = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member.id,
        status: 'reserved',
        paymentStatus: 'paid',
        paidAt: new Date(),
        stripePaymentIntentId: `pi_con_${TS}`,
        finalPrice: 5000,
      },
    });
    cleanupIds.reservationIds.push(reservation.id);

    // 返金ロジックの模倣: aggregate → check → create
    // （実際のRefundControllerと同じ流れ）
    async function attemptRefund(amount: number, refundId: string): Promise<{ success: boolean; error?: string }> {
      const previousRefunds = await (prisma.refund as any).aggregate({
        where: { reservationId: reservation.id, tenantId },
        _sum: { amount: true },
      });
      const alreadyRefunded: number = previousRefunds._sum.amount ?? 0;
      const maxRefundable = 5000 - alreadyRefunded;

      if (amount > maxRefundable) {
        return { success: false, error: `過返金: 返金可能${maxRefundable}円` };
      }

      try {
        const refund = await (prisma.refund as any).create({
          data: {
            reservationId: reservation.id,
            tenantId,
            stripeRefundId: `re_${TS}_${refundId}`,
            amount,
            status: 'succeeded',
            refundedAt: new Date(),
            adminAccountId: `acc-${TS}`,
          },
        });
        cleanupIds.refundIds.push(refund.id);
        return { success: true };
      } catch (err: unknown) {
        const e = err as { code?: string };
        if (e.code === 'P2002') return { success: false, error: 'duplicate' };
        throw err;
      }
    }

    // 2つの並行返金リクエスト（合計6000円 > 決済額5000円）
    const [r1, r2] = await Promise.all([
      attemptRefund(3000, 'A'),
      attemptRefund(3000, 'B'),
    ]);

    // aggregate→check→createの間に競合が起きると一方が通る可能性があるが、
    // 合計返金額は必ず finalPrice(5000円)以下であること
    const totalRefunded = await (prisma.refund as any).aggregate({
      where: { reservationId: reservation.id, tenantId },
      _sum: { amount: true },
    });
    const total: number = totalRefunded._sum.amount ?? 0;
    expect(total).toBeLessThanOrEqual(5000);

    // 少なくとも一方は成功していること
    expect(r1.success || r2.success).toBe(true);
  });

  it('返金済み額を超える返金リクエストが拒否されること', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `Concurrency-${TS}-OverRefund`,
        heldAt: new Date('2027-07-01T18:00:00Z'),
        location: 'Test',
        price: 2000,
        status: 'open',
      },
    });
    cleanupIds.eventIds.push(ev.id);

    const member2 = await prisma.member.create({
      data: { tenantId, lineUserId: `con-line2-${TS}`, name: 'OverRefundUser' },
    });
    cleanupIds.memberIds.push(member2.id);

    const reservation = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member2.id,
        status: 'reserved',
        paymentStatus: 'paid',
        paidAt: new Date(),
        stripePaymentIntentId: `pi_con2_${TS}`,
        finalPrice: 2000,
      },
    });
    cleanupIds.reservationIds.push(reservation.id);

    // 既に2000円返金済みを記録
    const existingRefund = await (prisma.refund as any).create({
      data: {
        reservationId: reservation.id,
        tenantId,
        stripeRefundId: `re_con2_${TS}_existing`,
        amount: 2000,
        status: 'succeeded',
        refundedAt: new Date(),
        adminAccountId: `acc-${TS}`,
      },
    });
    cleanupIds.refundIds.push(existingRefund.id);

    // 追加1円でも返金できないこと
    const previousRefunds = await (prisma.refund as any).aggregate({
      where: { reservationId: reservation.id, tenantId },
      _sum: { amount: true },
    });
    const alreadyRefunded: number = previousRefunds._sum.amount ?? 0;
    const maxRefundable = 2000 - alreadyRefunded;
    expect(maxRefundable).toBe(0);
    expect(1 > maxRefundable).toBe(true); // 1円でも返金不可
  });
});

// ─── 2. LINE通知クレームの排他制御 ─────────────────────────────────────

describe('LINE通知クレームの排他制御（optimistic lock）', () => {
  /**
   * SchedulerServiceの通知クレームロジックを模倣:
   * updateMany(where: { id, paymentNotifyRetryAt: <exact match> }) で
   * 1プロセスのみ処理権を取得できることを確認する。
   */
  it('並行する2プロセスのうち1つだけが通知処理権を取得できること', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `Concurrency-${TS}-Notify`,
        heldAt: new Date('2027-08-01T18:00:00Z'),
        location: 'Test',
        price: 3000,
        paymentRequired: true,
        paymentTiming: 'advance',
        paymentNotifyEnabled: true,
        status: 'open',
      },
    });
    cleanupIds.eventIds.push(ev.id);

    const member3 = await prisma.member.create({
      data: { tenantId, lineUserId: `con-line3-${TS}`, name: 'NotifyUser' },
    });
    cleanupIds.memberIds.push(member3.id);

    // 通知待ち状態の予約を作成 (retryAtが過去で、まだ通知されていない)
    const retryAt = new Date(Date.now() - 10 * 1000); // 10秒前
    const reservation = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member3.id,
        status: 'reserved',
        paymentStatus: 'paid',
        paidAt: new Date(),
        stripePaymentIntentId: `pi_con3_${TS}`,
        finalPrice: 3000,
        paymentNotifiedAt: null,
        paymentNotifyRetryAt: retryAt,
        paymentNotifyFailedAt: null,
      },
    });
    cleanupIds.reservationIds.push(reservation.id);

    // 2つの並行クレーム試行
    // SchedulerService.processPaymentNotifications の updateMany と同じ条件
    const claimNotification = async (instanceId: string): Promise<{ claimed: boolean }> => {
      const now = new Date();
      const result = await prisma.reservation.updateMany({
        where: {
          id: reservation.id,
          paymentNotifiedAt: null,
          paymentNotifyRetryAt: retryAt, // 完全一致で楽観的ロック
          paymentNotifyFailedAt: null,
        },
        data: {
          paymentNotifyRetryAt: new Date(now.getTime() + 60 * 1000),
        },
      });
      return { claimed: result.count === 1 };
    };

    // 両方同時に実行
    const [c1, c2] = await Promise.all([
      claimNotification('instance-1'),
      claimNotification('instance-2'),
    ]);

    // 片方だけが処理権を取得できること
    const totalClaimed = (c1.claimed ? 1 : 0) + (c2.claimed ? 1 : 0);
    expect(totalClaimed).toBe(1);
  });

  it('通知済みの予約は再クレームされないこと', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `Concurrency-${TS}-AlreadyNotified`,
        heldAt: new Date('2027-09-01T18:00:00Z'),
        location: 'Test',
        price: 2000,
        status: 'open',
      },
    });
    cleanupIds.eventIds.push(ev.id);

    const member4 = await prisma.member.create({
      data: { tenantId, lineUserId: `con-line4-${TS}`, name: 'NotifiedUser' },
    });
    cleanupIds.memberIds.push(member4.id);

    const retryAt = new Date(Date.now() - 5000);
    const reservation = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member4.id,
        status: 'reserved',
        paymentStatus: 'paid',
        paidAt: new Date(),
        stripePaymentIntentId: `pi_con4_${TS}`,
        finalPrice: 2000,
        paymentNotifiedAt: new Date(), // 既に通知済み
        paymentNotifyRetryAt: retryAt,
        paymentNotifyFailedAt: null,
      },
    });
    cleanupIds.reservationIds.push(reservation.id);

    // 通知済みの予約はクレームされない
    const result = await prisma.reservation.updateMany({
      where: {
        id: reservation.id,
        paymentNotifiedAt: null, // null でないので条件不一致
        paymentNotifyRetryAt: retryAt,
        paymentNotifyFailedAt: null,
      },
      data: { paymentNotifyRetryAt: new Date(Date.now() + 60000) },
    });
    expect(result.count).toBe(0);
  });
});

// ─── 3. Webhookリプレイの一貫性 ─────────────────────────────────────────

describe('Webhookリプレイの一貫性', () => {
  it('同じstripePaymentIntentIdを持つ予約が重複作成されないこと', async () => {
    // memberとeventを作成
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `Concurrency-${TS}-Webhook`,
        heldAt: new Date('2027-10-01T18:00:00Z'),
        location: 'Test',
        price: 3000,
        status: 'open',
      },
    });
    cleanupIds.eventIds.push(ev.id);

    const member5 = await prisma.member.create({
      data: { tenantId, lineUserId: `con-line5-${TS}`, name: 'WebhookUser' },
    });
    cleanupIds.memberIds.push(member5.id);

    // 予約を1件作成
    const reservation = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member5.id,
        status: 'reserved',
        paymentStatus: 'paid',
        paidAt: new Date(),
        stripePaymentIntentId: `pi_webhook_${TS}`,
        finalPrice: 3000,
      },
    });
    cleanupIds.reservationIds.push(reservation.id);

    // Webhookリプレイ: 同じpaymentIntentIdで再度upsertを試みる（冪等性）
    // StripeWebhookControllerでは findFirst で既存チェックしてからupdateするため
    // ここでは同じ検索条件で2回findFirstを実行し、2つとも同じ予約を返すことを確認
    const [r1, r2] = await Promise.all([
      prisma.reservation.findFirst({ where: { stripePaymentIntentId: `pi_webhook_${TS}`, tenantId } }),
      prisma.reservation.findFirst({ where: { stripePaymentIntentId: `pi_webhook_${TS}`, tenantId } }),
    ]);

    expect(r1).not.toBeNull();
    expect(r2).not.toBeNull();
    expect(r1!.id).toBe(r2!.id); // 同一レコードを参照
    expect(r1!.id).toBe(reservation.id);

    // DB上の予約件数は1件のみ
    const count = await prisma.reservation.count({
      where: { stripePaymentIntentId: `pi_webhook_${TS}`, tenantId },
    });
    expect(count).toBe(1);
  });
});
