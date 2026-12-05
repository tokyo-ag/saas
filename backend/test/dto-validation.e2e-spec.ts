/**
 * HTTP-level DTO validation regression tests
 *
 * Verifies that ValidationPipe(whitelist:true, transform:true) correctly
 * rejects invalid payloads and accepts valid ones for the 4 DTOs that
 * were previously missing class-validator decorators.
 *
 * Run: npx jest --config=test/jest-e2e.json dto-validation
 */
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/integration_test';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-me';
process.env.NODE_ENV = 'test';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

const TEST_DB = process.env.DATABASE_URL!;
const TS = Date.now().toString(36).toUpperCase();

let app: INestApplication<App>;
let prisma: PrismaClient;
let jwtService: JwtService;
let tenantId: string;
let adminToken: string;
let superadminToken: string;

/** ValidationPipe が出力する配列形式のエラーか判定 */
function isValidationError(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  // NestJS ValidationPipe returns { statusCode: 400, message: string[], error: 'Bad Request' }
  return b.statusCode === 400 && Array.isArray(b.message);
}

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = moduleFixture.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();

  jwtService = moduleFixture.get<JwtService>(JwtService);
  prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
  await prisma.$connect();

  // テスト用テナント作成
  const t = await prisma.tenant.create({ data: { name: `DtoTest-${TS}`, plan: 'pro' } });
  tenantId = t.id;

  // 管理者トークン（AdminGuard 通過用）
  adminToken = jwtService.sign({ sub: `admin-${TS}`, tenantId });
  // スーパー管理者トークン（SuperadminGuard 通過用）
  superadminToken = jwtService.sign({ sub: `sa-${TS}`, isSuperadmin: true });
});

afterAll(async () => {
  await prisma.tenant.deleteMany({ where: { name: { startsWith: `DtoTest-${TS}` } } });
  await prisma.$disconnect();
  await app.close();
});

// ─── 1. CreatePaymentLinkDto ─────────────────────────────────────────────────

describe('POST /admin/comiu-pay/links — CreatePaymentLinkDto バリデーション', () => {
  const url = '/admin/comiu-pay/links';

  it('ラベルが空文字のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label: '', amount: 1000 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
    const msgs: string[] = res.body.message;
    expect(msgs.some((m) => m.includes('ラベルを入力してください'))).toBe(true);
  });

  it('ラベルなし（whitelist strip後 undefined）で ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 1000 }); // label を省略
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('amount が整数でないとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label: 'VIP', amount: 'abc' });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('amount が 100 未満のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label: 'VIP', amount: 50 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('label と amount が正常値のとき ValidationPipe を通過すること（サービスエラーは validation 由来ではない）', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label: 'VIP', amount: 3000 });
    // ValidationPipe エラー（配列形式 message）ではないこと
    expect(isValidationError(res.body)).toBe(false);
    // サービス層のエラー（Stripe未連携等）は許容
  });
});

// ─── 2. CreatePlanDto ────────────────────────────────────────────────────────

describe('POST /admin/subscriptions/plans — CreatePlanDto バリデーション', () => {
  const url = '/admin/subscriptions/plans';

  it('name が空のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: '', monthlyPrice: 1000 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
    const msgs: string[] = res.body.message;
    expect(msgs.some((m) => m.includes('プラン名は必須です'))).toBe(true);
  });

  it('monthlyPrice が整数でないとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'スタンダード', monthlyPrice: 'free' });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('monthlyPrice が 100 未満のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'スタンダード', monthlyPrice: 50 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('必須項目がすべて正常なとき ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'テストプラン', monthlyPrice: 1000 });
    expect(isValidationError(res.body)).toBe(false);
  });

  it('description（任意）を含めても ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'テストプラン2',
        monthlyPrice: 2000,
        description: '特典なし\n2行目の説明',
      });
    expect(isValidationError(res.body)).toBe(false);
  });
});

// ─── 3. UpdatePlanDto ────────────────────────────────────────────────────────

describe('PUT /admin/subscriptions/plans/:id — UpdatePlanDto バリデーション', () => {
  const url = '/admin/subscriptions/plans/nonexistent-id';

  it('空の更新ボディ（全任意）でも ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(isValidationError(res.body)).toBe(false);
  });

  it('active=false を含めても ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ active: false });
    expect(isValidationError(res.body)).toBe(false);
  });

  it('memberEventPriceMale=0 を含めても ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberEventPriceMale: 0 });
    expect(isValidationError(res.body)).toBe(false);
  });

  it('memberEventPriceMale が負数のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ memberEventPriceMale: -100 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });
});

// ─── 4. CreateRefundDto ──────────────────────────────────────────────────────

describe('POST /admin/refunds — CreateRefundDto バリデーション', () => {
  const url = '/admin/refunds';

  it('reservationId が省略されたとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 500 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
    const msgs: string[] = res.body.message;
    expect(msgs.some((m) => m.includes('予約IDは必須です'))).toBe(true);
  });

  it('amount が 0 のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reservationId: 'rsv-001', amount: 0 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
    const msgs: string[] = res.body.message;
    expect(msgs.some((m) => m.includes('1円以上'))).toBe(true);
  });

  it('amount が負数のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reservationId: 'rsv-001', amount: -500 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('amount が整数でないとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reservationId: 'rsv-001', amount: 1.5 });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('返金額に 100 円単位制限はないこと（1円・奇数金額が ValidationPipe を通過）', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reservationId: 'rsv-001', amount: 333 });
    // ValidationPipe は通過し、サービス層でエラー（予約未存在等）になる
    expect(isValidationError(res.body)).toBe(false);
  });

  it('reason（任意）を含めても ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .post(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reservationId: 'rsv-001', amount: 1000, reason: 'キャンセル' });
    expect(isValidationError(res.body)).toBe(false);
  });
});

// ─── 5. UpsertFeeConfigDto ───────────────────────────────────────────────────

describe('PUT /superadmin/fee-configs — UpsertFeeConfigDto バリデーション', () => {
  const url = '/superadmin/fee-configs';

  it('tenantId が省略されたとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ paymentType: 'payment_link', feeRate: 0.007, enabled: false });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
    const msgs: string[] = res.body.message;
    expect(msgs.some((m) => m.includes('tenantId は必須です'))).toBe(true);
  });

  it('paymentType が不正値のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ tenantId: 't1', paymentType: 'invalid_type', feeRate: 0.007, enabled: false });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('feeRate が 1 超のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ tenantId: 't1', paymentType: 'payment_link', feeRate: 1.5, enabled: false });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('feeRate が負数のとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ tenantId: 't1', paymentType: 'subscription', feeRate: -0.01, enabled: true });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('enabled が boolean でないとき ValidationPipe が 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ tenantId: 't1', paymentType: 'subscription', feeRate: 0.007, enabled: 'yes' });
    expect(res.status).toBe(400);
    expect(isValidationError(res.body)).toBe(true);
  });

  it('feeRate=0, enabled=false が ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ tenantId: tenantId, paymentType: 'payment_link', feeRate: 0, enabled: false });
    expect(isValidationError(res.body)).toBe(false);
  });

  it('feeRate=0.007, enabled=false が ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ tenantId: tenantId, paymentType: 'event_advance', feeRate: 0.007, enabled: false });
    expect(isValidationError(res.body)).toBe(false);
  });

  it('feeRate=0.009, enabled=false が ValidationPipe を通過すること', async () => {
    const res = await request(app.getHttpServer())
      .put(url)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ tenantId: tenantId, paymentType: 'subscription', feeRate: 0.009, enabled: false });
    expect(isValidationError(res.body)).toBe(false);
  });

  it('3種類すべての paymentType が ValidationPipe を通過すること', async () => {
    for (const pt of ['event_advance', 'payment_link', 'subscription'] as const) {
      const res = await request(app.getHttpServer())
        .put(url)
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({ tenantId: tenantId, paymentType: pt, feeRate: 0, enabled: false });
      expect(isValidationError(res.body)).toBe(false);
    }
  });
});

// ─── 6. GET /admin/tenant/fee-configs ─────────────────────────────────────────

describe('GET /admin/tenant/fee-configs — 認証・テナント分離・レスポンス形式', () => {
  const url = '/admin/tenant/fee-configs';

  it('未認証アクセスを拒否すること（401）', async () => {
    const res = await request(app.getHttpServer()).get(url);
    expect(res.status).toBe(401);
  });

  it('管理者トークンで 200 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('レスポンスに paypayStatus が含まれること', async () => {
    const res = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(['disabled', 'capability_pending', 'unavailable', 'available']).toContain(res.body.paypayStatus);
  });

  it('configs に 3 件（event_advance / payment_link / subscription）が含まれること', async () => {
    const res = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.configs)).toBe(true);
    expect(res.body.configs).toHaveLength(3);
    const types = res.body.configs.map((c: { paymentType: string }) => c.paymentType).sort();
    expect(types).toEqual(['event_advance', 'payment_link', 'subscription'].sort());
  });

  it('各 config に feeRate / standardFeeRate / enabled / isCustom が含まれること', async () => {
    const res = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    for (const config of res.body.configs) {
      expect(typeof config.feeRate).toBe('number');
      expect(typeof config.standardFeeRate).toBe('number');
      expect(typeof config.enabled).toBe('boolean');
      expect(typeof config.isCustom).toBe('boolean');
    }
  });

  it('テナント固有設定なしの場合 isCustom=false かつ standardFeeRate と feeRate が一致すること', async () => {
    const res = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    for (const config of res.body.configs) {
      if (!config.isCustom) {
        expect(config.feeRate).toBe(config.standardFeeRate);
      }
    }
  });

  it('テナント分離: 別テナントのトークンでは別テナントのデータが返ること', async () => {
    const tenant2 = await prisma.tenant.create({ data: { name: `DtoTest2-${TS}` } });
    const adminToken2 = jwtService.sign({ sub: `admin2-${TS}`, tenantId: tenant2.id });

    // 前回テスト実行の残留レコードを除去してから作成
    await prisma.appFeeConfig.deleteMany({ where: { tenantId, paymentType: 'payment_link' } });
    await prisma.appFeeConfig.create({
      data: { tenantId, paymentType: 'payment_link', feeRate: 0.005, enabled: true },
    });

    const res1 = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${adminToken}`);
    const plConfig1 = res1.body.configs.find((c: { paymentType: string }) => c.paymentType === 'payment_link');
    expect(plConfig1.isCustom).toBe(true);

    const res2 = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${adminToken2}`);
    const plConfig2 = res2.body.configs.find((c: { paymentType: string }) => c.paymentType === 'payment_link');
    expect(plConfig2.isCustom).toBe(false);

    await prisma.appFeeConfig.deleteMany({ where: { tenantId } });
    await prisma.tenant.delete({ where: { id: tenant2.id } });
  });
});

// ─── 7. PATCH /admin/tenant/paypay ───────────────────────────────────────────

describe('PATCH /admin/tenant/paypay — 認証・バリデーション', () => {
  const url = '/admin/tenant/paypay';

  it('未認証アクセスを拒否すること（401）', async () => {
    const res = await request(app.getHttpServer()).patch(url).send({ wanted: true });
    expect(res.status).toBe(401);
  });

  it('wanted=true で 200 を返しpaypayWanted=trueになること', async () => {
    const res = await request(app.getHttpServer())
      .patch(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ wanted: true });
    expect(res.status).toBe(200);
    expect(res.body.paypayWanted).toBe(true);
  });

  it('wanted=false で 200 を返しpaypayWanted=falseになること', async () => {
    const res = await request(app.getHttpServer())
      .patch(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ wanted: false });
    expect(res.status).toBe(200);
    expect(res.body.paypayWanted).toBe(false);
  });

  it('wanted が boolean でないとき 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .patch(url)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ wanted: 'yes' });
    expect(res.status).toBe(400);
  });

  it('非PROプランのテナントは 403 を返すこと', async () => {
    const freeTenant = await prisma.tenant.create({ data: { name: `DtoTestFree-${TS}`, plan: 'free' } });
    const freeToken = jwtService.sign({ sub: `free-admin-${TS}`, tenantId: freeTenant.id });
    const res = await request(app.getHttpServer())
      .patch(url)
      .set('Authorization', `Bearer ${freeToken}`)
      .send({ wanted: true });
    expect(res.status).toBe(403);
    await prisma.tenant.delete({ where: { id: freeTenant.id } });
  });
});

// ─── 8. 競合CMS (Superadmin) ─────────────────────────────────────────────────

describe('競合CMS CRUD — 認証・DTO・公開制御', () => {
  let createdCompetitorId: string;
  const TS2 = Date.now().toString(36).toUpperCase() + 'C';

  it('未認証アクセスで 401 を返すこと（GET /superadmin/competitors）', async () => {
    const res = await request(app.getHttpServer()).get('/superadmin/competitors');
    expect(res.status).toBe(401);
  });

  it('管理者トークンで 403 を返すこと（Superadmin専用）', async () => {
    const res = await request(app.getHttpServer())
      .get('/superadmin/competitors')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
  });

  it('slug が不正（大文字含む）で 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post('/superadmin/competitors')
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ slug: 'Invalid_Slug', name: 'Test' });
    expect(res.status).toBe(400);
  });

  it('必須フィールド（name）なしで 400 を返すこと', async () => {
    const res = await request(app.getHttpServer())
      .post('/superadmin/competitors')
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ slug: `test-${TS2.toLowerCase()}` });
    expect(res.status).toBe(400);
  });

  it('有効なデータで競合を作成できること（draft）', async () => {
    const res = await request(app.getHttpServer())
      .post('/superadmin/competitors')
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ slug: `test-${TS2.toLowerCase()}`, name: `Test-${TS2}`, status: 'draft' });
    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();
    expect(res.body.slug).toBe(`test-${TS2.toLowerCase()}`);
    createdCompetitorId = res.body.id;
  });

  it('draft競合は一般公開APIに含まれないこと', async () => {
    const res = await request(app.getHttpServer()).get('/public/competitors');
    expect(res.status).toBe(200);
    const ids = (res.body as Array<{ id: string }>).map((c) => c.id);
    expect(ids).not.toContain(createdCompetitorId);
  });

  it('status=invalid で 400 を返すこと', async () => {
    if (!createdCompetitorId) return;
    const res = await request(app.getHttpServer())
      .patch(`/superadmin/competitors/${createdCompetitorId}`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ status: 'invalid_status' });
    expect(res.status).toBe(400);
  });

  it('published に変更後は一般公開APIに含まれること', async () => {
    if (!createdCompetitorId) return;
    const patch = await request(app.getHttpServer())
      .patch(`/superadmin/competitors/${createdCompetitorId}`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ status: 'published' });
    expect(patch.status).toBe(200);

    const pub = await request(app.getHttpServer()).get('/public/competitors');
    expect(pub.status).toBe(200);
    const ids = (pub.body as Array<{ id: string }>).map((c) => c.id);
    expect(ids).toContain(createdCompetitorId);
  });

  it('archived に変更後は一般公開APIに含まれないこと', async () => {
    if (!createdCompetitorId) return;
    await request(app.getHttpServer())
      .patch(`/superadmin/competitors/${createdCompetitorId}`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ status: 'archived' });

    const pub = await request(app.getHttpServer()).get('/public/competitors');
    expect(pub.status).toBe(200);
    const ids = (pub.body as Array<{ id: string }>).map((c) => c.id);
    expect(ids).not.toContain(createdCompetitorId);
  });

  it('機能比較UpsertでplanId=nullのfeatureを登録できること', async () => {
    if (!createdCompetitorId) return;
    const res = await request(app.getHttpServer())
      .put(`/superadmin/competitors/${createdCompetitorId}/features`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({
        features: [
          { featureKey: 'homepage', status: 'support' },
          { featureKey: 'subscription', status: 'unsupported' },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.upserted).toBe(2);
  });

  it('feature status が不正値で 400 を返すこと', async () => {
    if (!createdCompetitorId) return;
    const res = await request(app.getHttpServer())
      .put(`/superadmin/competitors/${createdCompetitorId}/features`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ features: [{ featureKey: 'homepage', status: 'invalid_status' }] });
    expect(res.status).toBe(400);
  });

  afterAll(async () => {
    if (createdCompetitorId) {
      await prisma.competitor.delete({ where: { id: createdCompetitorId } }).catch(() => {});
    }
  });
});
