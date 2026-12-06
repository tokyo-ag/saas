/**
 * COMIU PAY 利用規約同意画面 Playwright テスト
 *
 * 11シナリオ:
 * 1. 4チェック未入力→同意ボタン無効
 * 2. 一部チェック→同意ボタン無効
 * 3. 全チェック→同意ボタン有効
 * 4. 全チェック入力後→ボタン活性化
 * 5. 保存失敗時エラーメッセージ表示
 * 6. 現行規約なし→「準備中」エラーメッセージ
 * 7. 旧バージョン同意済み（再同意が必要なバナー表示）
 * 8. 規約更新後の再同意
 * 9. 既存連携済みテナントへのバナー表示
 * 10. 新規Stripe連携→同意モーダルが開く
 * 11. スマートフォン幅でのレイアウト確認
 */
import { test, expect } from '@playwright/test';
import { setAuthToken } from './helpers/auth';
import { mockAdminApis } from './helpers/mock-api';

const MOCK_FEE_DISPLAY = {
  paypayStatus: 'disabled',
  paypayWanted: false,
  configs: [
    { paymentType: 'event_advance', feeRate: 0.009, standardFeeRate: 0.009, enabled: false, isCustom: false },
    { paymentType: 'payment_link', feeRate: 0.009, standardFeeRate: 0.009, enabled: false, isCustom: false },
    { paymentType: 'subscription', feeRate: 0.007, standardFeeRate: 0.007, enabled: false, isCustom: false },
  ],
};

const MOCK_TOS_CURRENT = {
  id: 'tos-v1',
  version: '1.0',
  title: 'COMIU PAY 利用規約 v1.0',
  content: 'テスト規約本文',
  contentHash: 'abc123',
  status: 'PUBLISHED',
  isCurrent: true,
  effectiveAt: '2026-12-01T00:00:00.000Z',
};

async function setupStripePageWithTos(
  page: Parameters<typeof mockAdminApis>[0],
  opts: {
    connected?: boolean;
    hasConsented?: boolean;
    tosCurrentVersion?: typeof MOCK_TOS_CURRENT | null;
    needsReconsent?: boolean;
  } = {},
) {
  const {
    connected = false,
    hasConsented = false,
    tosCurrentVersion = MOCK_TOS_CURRENT,
    needsReconsent = false,
  } = opts;

  await mockAdminApis(page);

  // テナント情報（plan: 'pro' が必要 - Stripe連携はPROプラン機能）
  await page.route('**/api/backend/admin/tenant', async (route) => {
    const url = route.request().url();
    if (!url.includes('/stats') && !url.includes('/growth') && !url.includes('/activity')
        && !url.includes('/support') && !url.includes('/fee-configs') && !url.includes('/paypay')
        && !url.includes('/public-pages') && !url.includes('/competitor') && !url.includes('/fee-simulator')) {
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({
          id: 'test-tenant-id', name: 'テスト団体', code: 'test', plan: 'pro',
          paymentMode: connected ? 'connect' : 'direct', subscriptionEnabled: true,
        }),
      });
    } else {
      await route.continue();
    }
  });

  // Stripe連携状態（実際のAPIパス: /stripe-connect/status）
  await page.route('**/api/backend/stripe-connect/status', async (route) => {
    if (connected) {
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({
          connected: true, chargesEnabled: true, payoutsEnabled: true,
          detailsSubmitted: true, requirementsDue: [], displayName: 'テスト団体',
          connectType: 'express', paymentMode: 'connect', accountId: 'acct_test123',
        }),
      });
    } else {
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({
          connected: false, chargesEnabled: false, payoutsEnabled: false,
          detailsSubmitted: false, requirementsDue: [], connectType: null, paymentMode: 'direct',
        }),
      });
    }
  });

  // TOS同意状態（実際のAPIパス: /stripe-connect/consent/status）
  await page.route('**/api/backend/stripe-connect/consent/status', async (route) => {
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        hasConsented,
        version: tosCurrentVersion?.version ?? null,
        agreedAt: hasConsented ? '2026-12-01T12:00:00.000Z' : null,
        requiresRe: needsReconsent,
      }),
    });
  });

  // 現行規約（実際のAPIパス: /public/tos/current）
  await page.route('**/api/backend/public/tos/current', async (route) => {
    if (tosCurrentVersion) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tosCurrentVersion) });
    } else {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'Not found' }) });
    }
  });

  // 手数料表示（mockAdminApisがcatch-allでstripe**をカバーするが念のため明示）
  await page.route('**/api/backend/admin/tenant/fee-configs', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_FEE_DISPLAY) });
  });

  await page.goto('/admin/settings/stripe');
  await setAuthToken(page);
  await page.goto('/admin/settings/stripe');
  await page.waitForLoadState('networkidle');
}

// ─────────────────────────────────────────────────────────────────────────────
// シナリオ1-4: 同意チェックボックスとボタン活性状態
// ─────────────────────────────────────────────────────────────────────────────

test.describe('COMIU PAY同意モーダル - チェックボックス動作', () => {
  test.beforeEach(async ({ page }) => {
    await setupStripePageWithTos(page, { connected: false, hasConsented: false, tosCurrentVersion: MOCK_TOS_CURRENT });
    // 連携ボタンをクリックしてモーダルを開く
    const connectBtn = page.locator('button:has-text("Stripeを連携する")');
    await expect(connectBtn).toBeVisible({ timeout: 10000 });
    await connectBtn.click();
    // モーダルが開くまで待つ
    await expect(page.locator('[role="dialog"], .fixed.inset-0').first()).toBeVisible({ timeout: 5000 });
  });

  test('【シナリオ1】4チェック未入力→同意ボタンは無効', async ({ page }) => {
    const submitBtn = page.locator('button:has-text("すべてに同意してStripeを連携する")');
    await expect(submitBtn).toBeVisible({ timeout: 5000 });
    await expect(submitBtn).toBeDisabled();
  });

  test('【シナリオ2】一部チェックのみ→同意ボタンは無効', async ({ page }) => {
    // 1つだけチェック
    const checkboxes = page.locator('input[type="checkbox"]');
    await checkboxes.first().check();
    const submitBtn = page.locator('button:has-text("すべてに同意してStripeを連携する")');
    await expect(submitBtn).toBeDisabled();
  });

  test('【シナリオ3】全チェック済み→同意ボタンが有効', async ({ page }) => {
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      await checkboxes.nth(i).check();
    }
    const submitBtn = page.locator('button:has-text("すべてに同意してStripeを連携する")');
    await expect(submitBtn).toBeEnabled({ timeout: 3000 });
  });

  test('【シナリオ4】全チェック後ボタンが活性化される', async ({ page }) => {
    const submitBtn = page.locator('button:has-text("すべてに同意してStripeを連携する")');
    // 最初は無効
    await expect(submitBtn).toBeDisabled();
    // 全チェック
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      await checkboxes.nth(i).check();
    }
    // 有効に変化
    await expect(submitBtn).toBeEnabled({ timeout: 3000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// シナリオ5: 保存失敗時エラーメッセージ
// ─────────────────────────────────────────────────────────────────────────────

test.describe('COMIU PAY同意モーダル - 保存失敗', () => {
  test('【シナリオ5】API保存失敗時にエラーメッセージが表示される', async ({ page }) => {
    await setupStripePageWithTos(page, { connected: false, hasConsented: false, tosCurrentVersion: MOCK_TOS_CURRENT });

    // 同意記録APIが失敗するようにモック
    await page.route('**/api/backend/admin/stripe/connect/consent', async (route) => {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Internal server error' }) });
    });

    const connectBtn = page.locator('button:has-text("Stripeを連携する")');
    await connectBtn.click();
    await expect(page.locator('[role="dialog"], .fixed.inset-0').first()).toBeVisible({ timeout: 5000 });

    // 全チェック
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      await checkboxes.nth(i).check();
    }

    const submitBtn = page.locator('button:has-text("すべてに同意してStripeを連携する")');
    await expect(submitBtn).toBeEnabled({ timeout: 3000 });
    await submitBtn.click();

    // エラーメッセージが表示される
    await expect(page.locator('text=/同意の記録に失敗|エラー/').first()).toBeVisible({ timeout: 5000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// シナリオ6: 現行規約なし→「準備中」エラー
// ─────────────────────────────────────────────────────────────────────────────

test.describe('COMIU PAY同意モーダル - 現行規約なし', () => {
  test('【シナリオ6】現行規約なし→「準備中」エラーメッセージが表示される', async ({ page }) => {
    await setupStripePageWithTos(page, {
      connected: false,
      hasConsented: false,
      tosCurrentVersion: null, // 現行規約なし
    });

    const connectBtn = page.locator('button:has-text("Stripeを連携する")');
    await expect(connectBtn).toBeVisible({ timeout: 10000 });
    await connectBtn.click();

    // モーダルが開かず、エラーメッセージが表示される
    await expect(page.locator('text=/準備中|利用開始準備/').first()).toBeVisible({ timeout: 5000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// シナリオ7-8: 既存同意済み・規約更新後の再同意
// ─────────────────────────────────────────────────────────────────────────────

test.describe('COMIU PAY同意モーダル - 再同意', () => {
  test('【シナリオ7】旧バージョン同意済み（再同意バナー表示）', async ({ page }) => {
    // 連携済みだが新バージョン未同意 → バナーが表示される
    await setupStripePageWithTos(page, {
      connected: true,
      hasConsented: false, // 新バージョン未同意
      needsReconsent: false,
      tosCurrentVersion: MOCK_TOS_CURRENT,
    });

    // 連携済みテナント向けの「規約更新」バナーが表示される
    await expect(page.locator('text=/規約が更新されました/').first()).toBeVisible({ timeout: 10000 });
  });

  test('【シナリオ8】規約更新後の再同意バナーにリンクが含まれる', async ({ page }) => {
    // 連携済みだが新バージョン未同意 → バナー + リンク
    await setupStripePageWithTos(page, {
      connected: true,
      hasConsented: false, // 新バージョン未同意
      needsReconsent: false,
      tosCurrentVersion: MOCK_TOS_CURRENT,
    });

    // 規約更新バナーが表示される
    await expect(page.locator('text=/規約が更新されました/').first()).toBeVisible({ timeout: 10000 });
    // 規約ページへのリンクが存在する
    await expect(page.locator('a[href*="/terms/pay"]').first()).toBeVisible({ timeout: 5000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// シナリオ9: 既存連携済みテナントへのバナー表示
// ─────────────────────────────────────────────────────────────────────────────

test.describe('COMIU PAY同意モーダル - 既存連携済みテナント', () => {
  test('【シナリオ9】既存連携済み・同意済みテナントは再同意バナーなし', async ({ page }) => {
    await setupStripePageWithTos(page, {
      connected: true,
      hasConsented: true,
      needsReconsent: false,
      tosCurrentVersion: MOCK_TOS_CURRENT,
    });

    // 連携済みセクションは表示される
    await expect(page.locator('text=連携済み').first()).toBeVisible({ timeout: 10000 });
    // 再同意バナーは表示されない
    const reconsentBanner = page.locator('text=/再同意|規約が更新/');
    await expect(reconsentBanner).toHaveCount(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// シナリオ10: 新規Stripe連携→同意モーダルが開く
// ─────────────────────────────────────────────────────────────────────────────

test.describe('COMIU PAY同意モーダル - 新規連携フロー', () => {
  test('【シナリオ10】新規Stripe連携ボタン→同意モーダルが開く', async ({ page }) => {
    await setupStripePageWithTos(page, {
      connected: false,
      hasConsented: false,
      tosCurrentVersion: MOCK_TOS_CURRENT,
    });

    const connectBtn = page.locator('button:has-text("Stripeを連携する")');
    await expect(connectBtn).toBeVisible({ timeout: 10000 });
    await connectBtn.click();

    // 同意モーダルが開く
    await expect(page.locator('[role="dialog"], .fixed.inset-0').first()).toBeVisible({ timeout: 5000 });
    // 規約タイトルまたは同意項目が含まれる
    await expect(page.locator('text=/COMIU PAY|利用規約|同意/').first()).toBeVisible({ timeout: 5000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// シナリオ11: スマートフォン幅でのレイアウト確認
// ─────────────────────────────────────────────────────────────────────────────

test.describe('COMIU PAY同意モーダル - スマートフォン表示', () => {
  test('【シナリオ11】スマートフォン幅でのページレイアウト確認', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 }); // iPhone 14相当
    await setupStripePageWithTos(page, {
      connected: false,
      hasConsented: false,
      tosCurrentVersion: MOCK_TOS_CURRENT,
    });

    // ページが正常に表示される（水平スクロールなし）
    expect(page.url()).not.toMatch(/\/(404|500)/);
    await expect(page.locator('body')).toBeVisible();

    // 連携ボタンが表示される
    const connectBtn = page.locator('button:has-text("Stripeを連携する")');
    await expect(connectBtn).toBeVisible({ timeout: 10000 });

    // モーダルを開く
    await connectBtn.click();
    await expect(page.locator('[role="dialog"], .fixed.inset-0').first()).toBeVisible({ timeout: 5000 });

    // モーダル内コンテンツがビューポート内に収まる（水平スクロールなし）
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
});
