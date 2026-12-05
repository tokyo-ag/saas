import { Page } from '@playwright/test';

// テスト用JWT（base64エンコード済み・実際の署名なし）
// クライアントはトークンをサーバーに送るだけで、ブラウザ側では検証しない
function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
  const body = btoa(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=/g, '');
  return `${header}.${body}.fake_signature_for_e2e_test`;
}

export const TEST_TOKEN = makeFakeJwt({
  sub: 'test-admin-id',
  tenantId: 'test-tenant-id',
  email: 'test@example.com',
  isSuperadmin: false,
});

export const SUPERADMIN_TOKEN = makeFakeJwt({
  sub: 'test-superadmin-id',
  email: 'superadmin@comiu.link',
  isSuperadmin: true,
});

/** localStorage + cookie にテスト用トークンをセットし、ログイン済み状態にする */
export async function setAuthToken(page: Page) {
  await page.evaluate((token) => {
    localStorage.setItem('organizer_token', token);
    document.cookie = `admin_token=${token}; path=/; max-age=3600; SameSite=Lax`;
  }, TEST_TOKEN);
}

/** スーパー管理者トークンをセットする（middleware が sa_token クッキーを確認する） */
export async function setSuperadminToken(page: Page) {
  await page.evaluate((token) => {
    localStorage.setItem('organizer_token', token);
    // middleware.ts は sa_token クッキーを参照する（admin_token とは別）
    document.cookie = `sa_token=${token}; path=/; max-age=3600; SameSite=Lax`;
  }, SUPERADMIN_TOKEN);
}

/** テナント情報モックレスポンス */
export const MOCK_TENANT = {
  id: 'test-tenant-id',
  name: 'テスト団体',
  code: 'test',
  liffId: 'test-liff-id',
  lineChannelId: null,
  lineChannelSecret: null,
  lineChannelAccessToken: null,
  stripeAccountId: null,
  stripeSecretKey: null,
  stripePublishableKey: null,
  paymentMode: 'connect',
  subscriptionEnabled: true,
  bellApprovalRequired: false,
  genderRequired: false,
  capacity: 30,
  adminName: 'テスト管理者',
  adminEmail: 'test@example.com',
  createdAt: '2026-01-01T00:00:00.000Z',
};
