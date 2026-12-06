/**
 * COMIU PAY 利用規約同意機能 E2E テスト
 *
 * Run: npx jest --config=test/jest-e2e.json pay-tos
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
let adminToken2: string; // 別テナント
let superadminToken: string;
let tosVersionId: string;

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = moduleFixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();

  jwtService = moduleFixture.get<JwtService>(JwtService);
  prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
  await prisma.$connect();

  const t = await prisma.tenant.create({ data: { name: `PayTosTest-${TS}` } });
  tenantId = t.id;
  const t2 = await prisma.tenant.create({ data: { name: `PayTosTest2-${TS}` } });

  adminToken = jwtService.sign({
    sub: `admin-${TS}`, tenantId, accountId: `acc-${TS}`, email: `admin-${TS}@test.com`,
  });
  adminToken2 = jwtService.sign({
    sub: `admin2-${TS}`, tenantId: t2.id, accountId: `acc2-${TS}`, email: `admin2-${TS}@test.com`,
  });
  superadminToken = jwtService.sign({ sub: `sa-${TS}`, isSuperadmin: true });
});

afterAll(async () => {
  // テスト用データをクリーンアップ
  await (prisma.payTosConsent as any).deleteMany({ where: { tenantId } });
  if (tosVersionId) {
    await (prisma.payTosConsent as any).deleteMany({ where: { tosVersionId } });
    await (prisma.payTosVersion as any).deleteMany({ where: { id: tosVersionId } });
  }
  await (prisma.payTosVersion as any).deleteMany({ where: { version: { startsWith: `TEST-${TS}` } } });
  await prisma.tenant.deleteMany({ where: { name: { startsWith: `PayTosTest` } } });
  await prisma.$disconnect();
  await app.close();
});

// 現行規約が未設定の状態でのテスト（SuperadminがisCurrent設定する前）
describe('StripeConnectController - 現行規約未設定時', () => {
  it('現行規約未設定で /onboard は403（準備中メッセージ）', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/stripe-connect/onboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
    expect(res.body.message).toMatch(/準備中/);
  });

  it('現行規約未設定で /oauth-url は403（準備中メッセージ）', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/stripe-connect/oauth-url')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
    expect(res.body.message).toMatch(/準備中/);
  });

  it('現行規約未設定でも同意状況確認は取得できる（hasConsented=false）', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/stripe-connect/consent/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(res.body.hasConsented).toBe(false);
    expect(res.body.version).toBeNull();
  });
});

describe('SuperadminController - 規約管理', () => {
  it('未認証では規約一覧を取得できない (401)', () => {
    return request(app.getHttpServer()).get('/api/superadmin/tos-versions').expect(401);
  });

  it('管理者トークンでは規約一覧を取得できない (403)', () => {
    return request(app.getHttpServer())
      .get('/api/superadmin/tos-versions')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
  });

  it('スーパー管理者: 規約バージョンを作成できる', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/superadmin/tos-versions')
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ version: `TEST-${TS}-1.0`, title: 'テスト規約', content: 'テスト規約本文' })
      .expect(201);
    expect(res.body.version).toBe(`TEST-${TS}-1.0`);
    expect(res.body.status).toBe('DRAFT');
    tosVersionId = res.body.id;
  });

  it('スーパー管理者: 重複バージョン作成は409', async () => {
    await request(app.getHttpServer())
      .post('/api/superadmin/tos-versions')
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ version: `TEST-${TS}-1.0`, title: '重複テスト', content: '本文' })
      .expect(409);
  });

  it('スーパー管理者: DRAFT規約は更新できる', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/superadmin/tos-versions/${tosVersionId}`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ title: '更新タイトル' })
      .expect(200);
    expect(res.body.title).toBe('更新タイトル');
  });

  it('スーパー管理者: 規約を公開できる', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/superadmin/tos-versions/${tosVersionId}/publish`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .expect(201);
    expect(res.body.status).toBe('PUBLISHED');
  });

  it('スーパー管理者: 公開済み規約は編集不可 (403)', async () => {
    await request(app.getHttpServer())
      .patch(`/api/superadmin/tos-versions/${tosVersionId}`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .send({ title: 'NG編集' })
      .expect(403);
  });

  it('スーパー管理者: 現行バージョンを設定できる', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/superadmin/tos-versions/${tosVersionId}/set-current`)
      .set('Authorization', `Bearer ${superadminToken}`)
      .expect(201);
    expect(res.body.isCurrent).toBe(true);
  });

  it('スーパー管理者: 同意状況一覧を取得できる', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/superadmin/tos-consent-overview')
      .set('Authorization', `Bearer ${superadminToken}`)
      .expect(200);
    expect(res.body.currentVersion).not.toBeNull();
    expect(res.body.currentVersion.version).toBe(`TEST-${TS}-1.0`);
  });
});

describe('StripeConnectController - 同意チェック', () => {
  it('未同意で /onboard は403', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/stripe-connect/onboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
    expect(res.body.message).toMatch(/同意/);
  });

  it('未同意で /oauth-url は403', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/stripe-connect/oauth-url')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
    expect(res.body.message).toMatch(/同意/);
  });

  it('同意状況確認: 未同意', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/stripe-connect/consent/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(res.body.hasConsented).toBe(false);
    expect(res.body.version).toBe(`TEST-${TS}-1.0`);
  });

  it('未認証での同意記録は401', async () => {
    await request(app.getHttpServer())
      .post('/api/stripe-connect/consent')
      .send({ tosVersionId, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true })
      .expect(401);
  });

  it('全チェック未入力での同意は400', async () => {
    await request(app.getHttpServer())
      .post('/api/stripe-connect/consent')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tosVersionId, consentTerms: false, consentExternal: false, consentRisk: false, consentFee: false })
      .expect(400);
  });

  it('一部チェック未入力での同意は400', async () => {
    await request(app.getHttpServer())
      .post('/api/stripe-connect/consent')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tosVersionId, consentTerms: true, consentExternal: false, consentRisk: true, consentFee: true })
      .expect(400);
  });

  it('全チェック入力で同意を記録できる', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/stripe-connect/consent')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tosVersionId, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true })
      .expect(201);
    expect(res.body.alreadyConsented).toBe(false);
    expect(res.body.consentId).toBeTruthy();
  });

  it('同意後: 同一バージョンへの重複同意は冪等（200/201、既存返却）', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/stripe-connect/consent')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tosVersionId, consentTerms: true, consentExternal: true, consentRisk: true, consentFee: true })
      .expect((r) => { expect([200, 201]).toContain(r.status); });
    expect(res.body.alreadyConsented).toBe(true);
  });

  it('同意後: 同意状況確認でhasConsented=true', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/stripe-connect/consent/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(res.body.hasConsented).toBe(true);
    expect(res.body.agreedAt).not.toBeNull();
  });

  it('テナント分離: 別テナントは未同意のまま', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/stripe-connect/consent/status')
      .set('Authorization', `Bearer ${adminToken2}`)
      .expect(200);
    expect(res.body.hasConsented).toBe(false);
  });
});

describe('PublicController - 公開規約', () => {
  it('現行規約を取得できる', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/public/tos/current')
      .expect(200);
    expect(res.body.version).toBe(`TEST-${TS}-1.0`);
    expect(res.body.content).toBeTruthy();
    expect(res.body.contentHash).toHaveLength(64);
  });

  it('公開バージョン一覧を取得できる', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/public/tos/versions')
      .expect(200);
    expect(Array.isArray(res.body)).toBe(true);
    const target = res.body.find((v: any) => v.version === `TEST-${TS}-1.0`);
    expect(target).toBeDefined();
  });

  it('バージョン指定で規約を取得できる', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/public/tos/versions/${tosVersionId}`)
      .expect(200);
    expect(res.body.id).toBe(tosVersionId);
  });

  it('公開規約と同意時の本文が一致する（同一contentHash）', async () => {
    const pubRes = await request(app.getHttpServer())
      .get('/api/public/tos/current')
      .expect(200);
    const consentRes = await (prisma.payTosConsent as any).findFirst({ where: { tenantId } });
    const versionRes = await (prisma.payTosVersion as any).findUnique({ where: { id: consentRes.tosVersionId } });
    expect(pubRes.body.contentHash).toBe(versionRes.contentHash);
  });
});
