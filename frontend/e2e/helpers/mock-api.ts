import { Page } from '@playwright/test';
import { MOCK_TENANT } from './auth';

// バックエンド API をモックする共通セットアップ
// NOTE: Playwright の route pattern で * はスラッシュ非含の1セグメントのみ。
//       サブパス込みでマッチするには ** を末尾に使う（例: **/admin/comiu-pay** で /comiu-pay/links も一致）。
export async function mockAdminApis(page: Page) {
  // 認証確認 (/api/backend/auth/me など)
  await page.route('**/api/backend/auth/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: 'test-admin-id', email: 'test@example.com',
    })});
  });

  // テナント情報（/admin/tenant および /admin/tenant/* をすべてカバー）
  await page.route('**/api/backend/admin/tenant**', async (route) => {
    const method = route.request().method();
    const url = route.request().url();
    if (url.includes('/stats')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        memberCount: 0, thisMonthEventCount: 0, totalReservationCount: 0,
        thisMonthReservationCount: 0, totalRevenue: 0, todayAccessCount: 0, todayReservationCount: 0,
      })});
    } else if (url.includes('/growth')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else if (url.includes('/activity')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else if (url.includes('/support')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else if (method === 'POST') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_TENANT) });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_TENANT) });
    }
  });

  // イベント一覧 (/admin/events および /admin/events/*)
  await page.route('**/api/backend/admin/events**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else {
      await route.continue();
    }
  });

  // 会員一覧
  await page.route('**/api/backend/admin/members**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // COMIU PAY（/admin/comiu-pay/links, /payments, etc. を全カバー）
  await page.route('**/api/backend/admin/comiu-pay**', async (route) => {
    const url = route.request().url();
    if (url.includes('/links')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else if (url.includes('/payments')) {
      // listPayments は { payments: ComiuPayment[]; total: number } を返す
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payments: [], total: 0 }) });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    }
  });

  // サブスク（プラン・会員・請求履歴）
  await page.route('**/api/backend/admin/subscriptions**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // 設定
  await page.route('**/api/backend/admin/settings**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  });

  // LINE設定
  await page.route('**/api/backend/admin/line**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  });

  // Stripe設定
  await page.route('**/api/backend/admin/stripe**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  });

  // 返金
  await page.route('**/api/backend/admin/refunds**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // ブログ
  await page.route('**/api/backend/admin/blog**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // レビュー
  await page.route('**/api/backend/admin/reviews**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // コラボイベント・コラボリクエスト
  await page.route('**/api/backend/admin/collab**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // アカウント情報
  await page.route('**/api/backend/admin/account**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'test-admin-id', email: 'test@example.com', name: 'テスト管理者' }),
    });
  });

  // 公開ページ
  await page.route('**/api/backend/admin/public-pages**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // サポートメッセージ
  await page.route('**/api/backend/admin/support**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });

  // プロフィールフォーム
  await page.route('**/api/backend/admin/profile-form**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(null) });
  });
}
