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
    } else if (url.includes('/fee-configs')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        paypayStatus: 'disabled',
        paypayWanted: false,
        configs: [
          { paymentType: 'event_advance', feeRate: 0.009, standardFeeRate: 0.009, enabled: false, isCustom: false },
          { paymentType: 'payment_link', feeRate: 0.009, standardFeeRate: 0.009, enabled: false, isCustom: false },
          { paymentType: 'subscription', feeRate: 0.007, standardFeeRate: 0.007, enabled: false, isCustom: false },
        ],
      })});
    } else if (url.includes('/paypay') && method === 'PATCH') {
      const body = JSON.parse(route.request().postData() ?? '{}');
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id: 'test-tenant-id',
        paypayWanted: body.wanted ?? false,
      })});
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

  // COMIU PAY（/admin/comiu-pay/links, /payments, /fee-summary etc. を全カバー）
  await page.route('**/api/backend/admin/comiu-pay**', async (route) => {
    const url = route.request().url();
    if (url.includes('/links')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else if (url.includes('/payments')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ payments: [], total: 0 }) });
    } else if (url.includes('/fee-summary')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        totalGross: 10000, totalStripeFee: 300, totalApplicationFee: 90,
        totalRefund: 0, totalFeeRefund: 0, netReceived: 9610,
      })});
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

export const MOCK_FEE_CONFIGS = [
  { id: 'cfg-global-event', tenantId: null, paymentType: 'event_advance', feeRate: 0.009, enabled: false, createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z' },
  { id: 'cfg-global-link', tenantId: null, paymentType: 'payment_link', feeRate: 0.009, enabled: false, createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z' },
  { id: 'cfg-global-sub', tenantId: null, paymentType: 'subscription', feeRate: 0.007, enabled: false, createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z' },
  { id: 'cfg-t1-event', tenantId: 'tenant-1', paymentType: 'event_advance', feeRate: 0.009, enabled: false, createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z' },
];

export const MOCK_FEE_HISTORY = [
  { id: 'hist-1', appFeeConfigId: 'cfg-t1-event', changedBy: 'superadmin@comiu.link', oldFeeRate: null, newFeeRate: 0.009, oldEnabled: null, newEnabled: false, reason: null, createdAt: '2026-12-05T00:00:00Z' },
];

/** スーパー管理者APIをモックする共通セットアップ */
export async function mockSuperadminApis(page: Page) {
  await page.route('**/api/backend/auth/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: 'test-superadmin-id', email: 'superadmin@comiu.link',
    })});
  });

  await page.route('**/api/backend/superadmin/tenants**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
      { id: 'tenant-1', name: 'テスト団体A', code: 'testa', active: true, banned: false, createdAt: '2026-01-01T00:00:00Z' },
    ])});
  });

  await page.route('**/api/backend/superadmin/fee-configs/tenant-1', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(
      MOCK_FEE_CONFIGS.filter((c) => c.tenantId === 'tenant-1')
    )});
  });

  await page.route('**/api/backend/superadmin/fee-configs**', async (route) => {
    const method = route.request().method();
    if (method === 'PUT') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FEE_CONFIGS[0]) });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FEE_CONFIGS) });
    }
  });

  await page.route('**/api/backend/superadmin/fee-history**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FEE_HISTORY) });
  });

  await page.route('**/api/backend/superadmin/revenue-report**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      totalApplicationFee: 9000, totalStripeFee: 30000, totalFeeRefund: 90, netRevenue: 8910,
      byPaymentType: [
        { paymentType: 'event_advance', applicationFee: 9000, feeRefund: 90 },
      ],
    })});
  });

  await page.route('**/api/backend/superadmin**', async (route) => {
    const url = route.request().url();
    if (url.includes('/banned-users')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else if (url.includes('/error-logs')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    } else if (url.includes('/fee-configs')) {
      const method = route.request().method();
      if (method === 'PUT') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FEE_CONFIGS[0]) });
      } else {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FEE_CONFIGS) });
      }
    } else if (url.includes('/fee-history')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FEE_HISTORY) });
    } else if (url.includes('/revenue-report')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        totalApplicationFee: 9000, totalStripeFee: 30000, totalFeeRefund: 90, netRevenue: 8910,
        byPaymentType: [{ paymentType: 'event_advance', applicationFee: 9000, feeRefund: 90 }],
      })});
    } else if (url.includes('/tenants') || url.endsWith('/superadmin')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
        { id: 'tenant-1', name: 'テスト団体A', code: 'testa', active: true, banned: false, createdAt: '2026-01-01T00:00:00Z' },
      ])});
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    }
  });
}
