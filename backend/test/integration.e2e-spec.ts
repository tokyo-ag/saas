/**
 * Real DB integration tests — requires migration_test DB on localhost:5432
 * Run: DATABASE_URL=postgresql://postgres:postgres@localhost:5432/migration_test npx jest --config=test/jest-e2e.json integration
 */
// Set DATABASE_URL before any module is loaded (PrismaService reads it in constructor)
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/integration_test';
process.env.JWT_SECRET = 'dev-secret-change-me';
process.env.NODE_ENV = 'test';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';

const TEST_DB = process.env.DATABASE_URL!;
const TS = Date.now().toString(36).toUpperCase(); // unique run prefix

// Seed data IDs — use globally tracked set for cleanup
const testIds = { tenantIds: [] as string[], memberIds: [] as string[], eventIds: [] as string[], reservationIds: [] as string[], planIds: [] as string[], subIds: [] as string[], refundIds: [] as string[], collabGroupIds: [] as string[] };

let app: INestApplication;
let prisma: PrismaClient;
let jwtService: JwtService;
let tenantId: string;
let tenant2Id: string;
let memberId: string;

function makeToken(tid: string): string {
  return jwtService.sign({ sub: `acc-${TS}`, tenantId: tid });
}

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = moduleFixture.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  await app.init();

  prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
  await prisma.$connect();

  jwtService = moduleFixture.get<JwtService>(JwtService);

  // Create test tenants
  const t1 = await prisma.tenant.create({ data: { name: `IntTest-${TS}-A` } });
  tenantId = t1.id;
  testIds.tenantIds.push(t1.id);

  const t2 = await prisma.tenant.create({ data: { name: `IntTest-${TS}-B` } });
  tenant2Id = t2.id;
  testIds.tenantIds.push(t2.id);

  // Create test member under tenant 1
  const m = await prisma.member.create({
    data: { tenantId, lineUserId: `line-${TS}`, name: 'Test User', gender: 'male' },
  });
  memberId = m.id;
  testIds.memberIds.push(m.id);
});

afterAll(async () => {
  // Cleanup in dependency order
  if (testIds.refundIds.length) await prisma.refund.deleteMany({ where: { id: { in: testIds.refundIds } } });
  if (testIds.reservationIds.length) await prisma.reservation.deleteMany({ where: { id: { in: testIds.reservationIds } } });
  if (testIds.subIds.length) await (prisma.memberSubscription as any).deleteMany({ where: { id: { in: testIds.subIds } } });
  if (testIds.planIds.length) await (prisma.subscriptionPlan as any).deleteMany({ where: { id: { in: testIds.planIds } } });
  if (testIds.collabGroupIds.length) await (prisma.collabGroup as any).deleteMany({ where: { id: { in: testIds.collabGroupIds } } });
  if (testIds.eventIds.length) await prisma.event.deleteMany({ where: { id: { in: testIds.eventIds } } });
  if (testIds.memberIds.length) await prisma.member.deleteMany({ where: { id: { in: testIds.memberIds } } });
  if (testIds.tenantIds.length) await prisma.tenant.deleteMany({ where: { id: { in: testIds.tenantIds } } });
  await prisma.$disconnect();
  await app.close();
});

// ─── 1. イベント作成と料金設定の保存・再取得 ───────────────────────────

describe('イベント作成と料金設定', () => {
  it('イベントを作成して料金フィールドを正確に保存・再取得できること', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `IntTest-${TS}-Event1`,
        heldAt: new Date('2027-01-15T18:00:00Z'),
        location: 'Test Location',
        price: 3000,
        priceMale: 3500,
        priceFemale: 2500,
        advanceDiscountEnabled: true,
        advancePrice: 2800,
        advancePriceMale: 3200,
        advancePriceFemale: 2200,
        paymentRequired: true,
        paymentTiming: 'advance',
      },
    });
    testIds.eventIds.push(ev.id);

    const fetched = await prisma.event.findUnique({ where: { id: ev.id } });
    expect(fetched).not.toBeNull();
    expect(fetched!.price).toBe(3000);
    expect(fetched!.priceMale).toBe(3500);
    expect(fetched!.priceFemale).toBe(2500);
    expect(fetched!.advancePrice).toBe(2800);
    expect(fetched!.advancePriceMale).toBe(3200);
    expect(fetched!.advancePriceFemale).toBe(2200);
    expect(fetched!.paymentRequired).toBe(true);
    expect(fetched!.paymentTiming).toBe('advance');
  });
});

// ─── 2. 男女別事前決済料金の反映 ────────────────────────────────────────

describe('男女別事前決済料金', () => {
  it('男女別料金が正しく設定・反映されること', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `IntTest-${TS}-GenderPrice`,
        heldAt: new Date('2027-02-10T18:00:00Z'),
        location: 'Test',
        price: 0,
        priceMale: 4000,
        priceFemale: 2000,
        advancePriceMale: 3600,
        advancePriceFemale: 1800,
        advanceDiscountEnabled: true,
        paymentRequired: true,
        paymentTiming: 'advance',
      },
    });
    testIds.eventIds.push(ev.id);

    // 男性メンバーへの料金確認
    const fetched = await prisma.event.findUnique({ where: { id: ev.id }, select: { priceMale: true, priceFemale: true, advancePriceMale: true, advancePriceFemale: true } });
    expect(fetched!.priceMale).toBe(4000);
    expect(fetched!.priceFemale).toBe(2000);
    expect(fetched!.advancePriceMale).toBe(3600);
    expect(fetched!.advancePriceFemale).toBe(1800);
  });
});

// ─── 3. コラボイベントの団体別決済設定 ──────────────────────────────────

describe('コラボイベント団体別決済設定', () => {
  it('2テナントのイベントがコラボグループ内で独立した料金設定を保持すること', async () => {
    // Tenant1 のイベント
    const ev1 = await prisma.event.create({
      data: {
        tenantId,
        title: `IntTest-${TS}-Collab-T1`,
        heldAt: new Date('2027-03-01T18:00:00Z'),
        location: 'Venue A',
        price: 3000,
        priceMale: 3500,
        paymentRequired: true,
        paymentTiming: 'advance',
      },
    });
    testIds.eventIds.push(ev1.id);

    // Tenant2 のイベント
    const ev2 = await prisma.event.create({
      data: {
        tenantId: tenant2Id,
        title: `IntTest-${TS}-Collab-T2`,
        heldAt: new Date('2027-03-01T18:00:00Z'),
        location: 'Venue B',
        price: 2500,
        priceMale: 2000,
        paymentRequired: false,
        paymentTiming: 'onsite',
      },
    });
    testIds.eventIds.push(ev2.id);

    // コラボグループを作成してリンク
    const group = await (prisma.collabGroup as any).create({
      data: { label: `IntTest-${TS}`, viewToken: `tok-${TS}` },
    });
    testIds.collabGroupIds.push(group.id);

    await (prisma.collabEventLink as any).createMany({
      data: [
        { collabGroupId: group.id, eventId: ev1.id },
        { collabGroupId: group.id, eventId: ev2.id },
      ],
    });

    // 各イベントの設定が独立していること
    const f1 = await prisma.event.findUnique({ where: { id: ev1.id }, select: { price: true, priceMale: true, paymentRequired: true, paymentTiming: true } });
    const f2 = await prisma.event.findUnique({ where: { id: ev2.id }, select: { price: true, priceMale: true, paymentRequired: true, paymentTiming: true } });

    expect(f1!.price).toBe(3000);
    expect(f1!.priceMale).toBe(3500);
    expect(f1!.paymentRequired).toBe(true);
    expect(f1!.paymentTiming).toBe('advance');

    expect(f2!.price).toBe(2500);
    expect(f2!.priceMale).toBe(2000);
    expect(f2!.paymentRequired).toBe(false);
    expect(f2!.paymentTiming).toBe('onsite');

    // Tenant1の設定変更がTenant2に影響しないこと
    await prisma.event.update({ where: { id: ev1.id }, data: { price: 9999 } });
    const f2After = await prisma.event.findUnique({ where: { id: ev2.id }, select: { price: true } });
    expect(f2After!.price).toBe(2500); // 変化なし
  });
});

// ─── 4. テナント分離 ────────────────────────────────────────────────────

describe('テナント分離', () => {
  it('Tenant1のイベントをTenant2のクエリで取得できないこと', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `IntTest-${TS}-IsolationCheck`,
        heldAt: new Date('2027-04-01T18:00:00Z'),
        location: 'Private Location',
        price: 1000,
      },
    });
    testIds.eventIds.push(ev.id);

    const result = await prisma.event.findFirst({
      where: { id: ev.id, tenantId: tenant2Id },
    });
    expect(result).toBeNull();
  });

  it('Tenant2のAPIトークンでTenant1のサブスク一覧を取得できないこと（HTTP）', async () => {
    // Tenant2のJWTでTenant1のサブスク一覧を叩いてもTenant2のデータのみ返ること
    const token = makeToken(tenant2Id);
    const res = await request(app.getHttpServer())
      .get('/admin/subscriptions/plans')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    // Tenant2のデータのみ含まれること（Tenant1のデータは含まれない）
    for (const plan of res.body as Array<{ id?: string }>) {
      const dbPlan = await (prisma.subscriptionPlan as any).findUnique({ where: { id: plan.id } });
      expect(dbPlan?.tenantId).toBe(tenant2Id);
    }
  });
});

// ─── 5. 予約時点の料金スナップショット ─────────────────────────────────

describe('予約時点の料金スナップショット', () => {
  it('予約に記録されたfinalPriceはイベント料金変更後も保持されること', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `IntTest-${TS}-Snapshot`,
        heldAt: new Date('2027-05-01T18:00:00Z'),
        location: 'Test',
        price: 3000,
        paymentRequired: true,
        status: 'open',
      },
    });
    testIds.eventIds.push(ev.id);

    const member2 = await prisma.member.create({
      data: { tenantId, lineUserId: `line2-${TS}`, name: 'User2', gender: 'male' },
    });
    testIds.memberIds.push(member2.id);

    const reservation = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member2.id,
        regularPrice: 3000,
        finalPrice: 3000,
        paymentStatus: 'pending',
        status: 'reserved',
      },
    });
    testIds.reservationIds.push(reservation.id);

    // イベントの料金を変更
    await prisma.event.update({ where: { id: ev.id }, data: { price: 9999 } });

    // 予約のfinalPriceは変更前の値のまま
    const r = await prisma.reservation.findUnique({ where: { id: reservation.id }, select: { finalPrice: true, regularPrice: true } });
    expect(r!.finalPrice).toBe(3000);
    expect(r!.regularPrice).toBe(3000);
  });
});

// ─── 6. サブスク会員料金の適用 ──────────────────────────────────────────

describe('サブスク会員料金の適用', () => {
  it('サブスクプランにmemberEventPriceMale/Femaleを設定して再取得できること', async () => {
    const plan = await (prisma.subscriptionPlan as any).create({
      data: {
        tenantId,
        name: `IntTest-${TS}-Plan`,
        monthlyPrice: 1980,
        features: ['event_discount'],
        memberEventPriceMale: 2500,
        memberEventPriceFemale: 1500,
        active: true,
      },
    });
    testIds.planIds.push(plan.id);

    const fetched = await (prisma.subscriptionPlan as any).findUnique({ where: { id: plan.id } });
    expect(fetched.memberEventPriceMale).toBe(2500);
    expect(fetched.memberEventPriceFemale).toBe(1500);
    expect(fetched.monthlyPrice).toBe(1980);

    // メンバーをサブスク登録
    const sub = await (prisma.memberSubscription as any).create({
      data: { tenantId, memberId, planId: plan.id, status: 'active' },
    });
    testIds.subIds.push(sub.id);

    // activeなサブスク一覧にこのメンバーが含まれること
    const activeSubs = await (prisma.memberSubscription as any).findMany({
      where: { tenantId, status: 'active' },
    });
    const found = activeSubs.find((s: { memberId: string }) => s.memberId === memberId);
    expect(found).toBeDefined();
    expect(found!.planId).toBe(plan.id);
  });
});

// ─── 7. サブスク管理APIの認証 ───────────────────────────────────────────

describe('サブスク管理API認証', () => {
  it('JWTなしで401が返ること', async () => {
    const res = await request(app.getHttpServer()).get('/admin/subscriptions/plans');
    expect(res.status).toBe(401);
  });

  it('不正なJWTで401が返ること', async () => {
    const res = await request(app.getHttpServer())
      .get('/admin/subscriptions/plans')
      .set('Authorization', 'Bearer invalid.token.here');
    expect(res.status).toBe(401);
  });

  it('有効なJWTで200が返ること', async () => {
    const token = makeToken(tenantId);
    const res = await request(app.getHttpServer())
      .get('/admin/subscriptions/plans')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

// ─── 8. COMIU PAY APIの認証 ─────────────────────────────────────────────

describe('COMIU PAY API認証', () => {
  it('JWTなしで401が返ること', async () => {
    const res = await request(app.getHttpServer()).get('/admin/comiu-pay/links');
    expect(res.status).toBe(401);
  });

  it('mobile-manage scopeのJWTで401が返ること', async () => {
    const badToken = jwtService.sign({ sub: `acc-${TS}`, tenantId, scope: 'mobile-manage' });
    const res = await request(app.getHttpServer())
      .get('/admin/comiu-pay/links')
      .set('Authorization', `Bearer ${badToken}`);
    expect(res.status).toBe(401);
  });

  it('有効な管理者JWTで200が返ること', async () => {
    const token = makeToken(tenantId);
    const res = await request(app.getHttpServer())
      .get('/admin/comiu-pay/payments')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});

// ─── 9. 既存予約データとの互換性 ────────────────────────────────────────

describe('既存予約データとの互換性', () => {
  it('paymentStatus/paymentNotifiedAt が null の既存予約を正常に取得できること', async () => {
    // 旧形式の予約（新フィールドがnull）
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `IntTest-${TS}-Legacy`,
        heldAt: new Date('2026-01-01T18:00:00Z'),
        location: 'Old Venue',
        price: 2000,
        status: 'open',
      },
    });
    testIds.eventIds.push(ev.id);

    const member3 = await prisma.member.create({
      data: { tenantId, lineUserId: `line3-${TS}`, name: 'OldUser', gender: 'female' },
    });
    testIds.memberIds.push(member3.id);

    // paymentStatus, paymentNotifiedAt等をnullとして作成
    const legacy = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member3.id,
        status: 'reserved',
        paymentStatus: null,
        paymentNotifiedAt: null,
        finalPrice: null,
        paidAt: null,
      },
    });
    testIds.reservationIds.push(legacy.id);

    // 取得できること
    const r = await prisma.reservation.findUnique({ where: { id: legacy.id } });
    expect(r).not.toBeNull();
    expect(r!.paymentStatus).toBeNull();
    expect(r!.paymentNotifiedAt).toBeNull();
    expect(r!.finalPrice).toBeNull();
  });

  it('paymentStatus=paid の予約でrefundsリレーションが正常に動作すること', async () => {
    const ev = await prisma.event.create({
      data: {
        tenantId,
        title: `IntTest-${TS}-Paid`,
        heldAt: new Date('2026-06-01T18:00:00Z'),
        location: 'Paid Venue',
        price: 5000,
        status: 'open',
      },
    });
    testIds.eventIds.push(ev.id);

    const member4 = await prisma.member.create({
      data: { tenantId, lineUserId: `line4-${TS}`, name: 'PaidUser', gender: 'male' },
    });
    testIds.memberIds.push(member4.id);

    const paid = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: ev.id,
        memberId: member4.id,
        status: 'reserved',
        paymentStatus: 'paid',
        paidAt: new Date(),
        stripePaymentIntentId: `pi_int_${TS}`,
        finalPrice: 5000,
      },
    });
    testIds.reservationIds.push(paid.id);

    // 返金レコードを作成
    const refund = await (prisma.refund as any).create({
      data: {
        reservationId: paid.id,
        tenantId,
        stripeRefundId: `re_int_${TS}`,
        amount: 1000,
        status: 'succeeded',
        refundedAt: new Date(),
        adminAccountId: `acc-${TS}`,
      },
    });
    testIds.refundIds.push(refund.id);

    // 予約にrefundsが紐付いていること
    const r = await prisma.reservation.findUnique({
      where: { id: paid.id },
      include: { refunds: true },
    });
    expect(r!.refunds).toHaveLength(1);
    expect(r!.refunds[0].amount).toBe(1000);
    expect(r!.refunds[0].stripeRefundId).toBe(`re_int_${TS}`);
  });
});

// ─── 10. Application Fee設定 ────────────────────────────────────────────────

describe('AppFeeConfig: 手数料設定とfeeConfigsの動作', () => {
  let feeConfigId: string;

  it('app_fee_configsテーブルに手数料設定を作成できること', async () => {
    // テナント固有設定を作成
    const config = await (prisma as unknown as { appFeeConfig: { create: (args: unknown) => Promise<unknown> } }).appFeeConfig.create({
      data: {
        tenantId,
        paymentType: 'event_advance',
        feeRate: 0.009,
        enabled: true,
      },
    }) as { id: string; tenantId: string | null; paymentType: string; enabled: boolean; feeRate: { toString: () => string } };
    feeConfigId = config.id;
    expect(config.tenantId).toBe(tenantId);
    expect(config.paymentType).toBe('event_advance');
    expect(config.enabled).toBe(true);
    expect(Number(config.feeRate)).toBeCloseTo(0.009, 4);
  });

  it('同一テナント・同一paymentTypeの重複作成が拒否されること', async () => {
    await expect(
      (prisma as unknown as { appFeeConfig: { create: (args: unknown) => Promise<unknown> } }).appFeeConfig.create({
        data: {
          tenantId,
          paymentType: 'event_advance',
          feeRate: 0.01,
          enabled: false,
        },
      }),
    ).rejects.toThrow();
  });

  it('feeConfigHistoryに変更履歴を記録できること', async () => {
    const history = await (prisma as unknown as { appFeeConfigHistory: { create: (args: unknown) => Promise<unknown> } }).appFeeConfigHistory.create({
      data: {
        configId: feeConfigId,
        tenantId,
        paymentType: 'event_advance',
        oldFeeRate: 0,
        newFeeRate: 0.009,
        oldEnabled: false,
        newEnabled: true,
        changedBy: `superadmin-${TS}`,
      },
    }) as { id: string; paymentType: string; newEnabled: boolean };
    expect(history.paymentType).toBe('event_advance');
    expect(history.newEnabled).toBe(true);
  });

  it('reservationにapplicationFeeAmountを保存できること', async () => {
    // event作成
    const event = await prisma.event.create({
      data: {
        tenantId,
        title: `Fee-Test-${TS}`,
        heldAt: new Date('2027-05-01T18:00:00Z'),
        location: 'FeeTestHall',
        price: 10000,
        status: 'open',
      },
    });
    testIds.eventIds.push(event.id);

    const member = await prisma.member.create({
      data: { tenantId, lineUserId: `fee-test-line-${TS}`, name: 'Fee Test User' },
    });
    testIds.memberIds.push(member.id);

    const reservation = await prisma.reservation.create({
      data: {
        tenantId,
        eventId: event.id,
        memberId: member.id,
        status: 'waiting_payment',
        paymentStatus: null,
        finalPrice: 10000,
        applicationFeeAmount: 90,
        applicationFeeRate: 0.009,
      },
    });
    testIds.reservationIds.push(reservation.id);

    expect(reservation.applicationFeeAmount).toBe(90);
    expect(Number(reservation.applicationFeeRate)).toBeCloseTo(0.009, 4);
  });

  it('refundにfeeRefundAmountを保存できること', async () => {
    // 既存のpaid予約を探す
    const paid = await prisma.reservation.findFirst({
      where: { tenantId, paymentStatus: 'paid' },
    });
    if (!paid) return; // 決済済みがない場合はスキップ

    const refund = await (prisma as unknown as { refund: { create: (args: unknown) => Promise<{ id: string; feeRefundAmount: number | null }> } }).refund.create({
      data: {
        reservationId: paid.id,
        tenantId,
        stripeRefundId: `re_fee_${TS}`,
        amount: 500,
        status: 'succeeded',
        refundedAt: new Date(),
        adminAccountId: `admin-fee-${TS}`,
        feeRefundAmount: 5,
      },
    });
    testIds.refundIds.push(refund.id);
    expect(refund.feeRefundAmount).toBe(5);
  });

  afterAll(async () => {
    if (feeConfigId) {
      await (prisma as unknown as { appFeeConfig: { deleteMany: (args: unknown) => Promise<unknown> } }).appFeeConfig.deleteMany({
        where: { tenantId, paymentType: 'event_advance' },
      });
    }
  });
});
