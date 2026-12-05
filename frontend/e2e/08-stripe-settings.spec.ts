import { test, expect } from '@playwright/test';
import { setAuthToken } from './helpers/auth';
import { mockAdminApis } from './helpers/mock-api';

const MOCK_CONNECT_STATUS_CONNECTED = {
  connected: true,
  chargesEnabled: true,
  payoutsEnabled: true,
  detailsSubmitted: true,
  requirementsDue: [],
  displayName: 'テスト団体',
  connectType: 'express',
  paymentMode: 'connect',
  accountId: 'acct_test123',
};

const MOCK_FEE_DISPLAY = {
  paypayStatus: 'disabled',
  paypayWanted: false,
  configs: [
    { paymentType: 'event_advance', feeRate: 0.009, standardFeeRate: 0.009, enabled: false, isCustom: false },
    { paymentType: 'payment_link', feeRate: 0.009, standardFeeRate: 0.009, enabled: false, isCustom: false },
    { paymentType: 'subscription', feeRate: 0.007, standardFeeRate: 0.007, enabled: false, isCustom: false },
  ],
};

async function setupPage(page: Parameters<typeof mockAdminApis>[0], feeDisplay = MOCK_FEE_DISPLAY) {
  await mockAdminApis(page);

  await page.route('**/api/backend/admin/tenant', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: 'test-tenant-id', name: 'テスト団体', code: 'test', plan: 'pro',
      paymentMode: 'connect', subscriptionEnabled: true,
    })});
  });

  await page.route('**/api/backend/admin/stripe/connect/status', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_CONNECT_STATUS_CONNECTED) });
  });

  await page.route('**/api/backend/admin/tenant/fee-configs', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(feeDisplay) });
  });

  await page.goto('/admin/settings/stripe');
  await setAuthToken(page);
  await page.goto('/admin/settings/stripe');
  await page.waitForLoadState('networkidle');
}

test.describe('Stripe決済設定画面', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page);
  });

  test('Stripe設定ページが正常に表示される', async ({ page }) => {
    expect(page.url()).not.toMatch(/\/(404|500)/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('COMIU手数料セクションが表示される', async ({ page }) => {
    await expect(page.locator('h2:has-text("COMIU手数料")').first()).toBeVisible({ timeout: 10000 });
  });

  test('COMIU標準料率テーブルが表示される（動的）', async ({ page }) => {
    await expect(page.locator('text=イベント事前決済').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=手動決済リンク').first()).toBeVisible();
    await expect(page.locator('text=サブスク・月謝').first()).toBeVisible();
    await expect(page.locator('text=0.9%').first()).toBeVisible();
    await expect(page.locator('text=0.7%').first()).toBeVisible();
  });

  test('旧表記「手数料はCOMIU側では0%」が表示されない', async ({ page }) => {
    const body = await page.locator('body').innerText();
    expect(body).not.toContain('手数料はCOMIU側では0%');
    expect(body).not.toContain('COMIU手数料0%');
    expect(body).not.toContain('決済手数料無料');
  });

  test('Stripe手数料は別途と表記される', async ({ page }) => {
    await expect(page.locator('text=Stripe手数料について').first()).toBeVisible({ timeout: 10000 });
  });

  test('新規決済に適用される料率の注記が表示される', async ({ page }) => {
    await expect(page.locator('text=新規決済に適用されます').first()).toBeVisible({ timeout: 10000 });
  });

  test('PayPayセクションが表示される', async ({ page }) => {
    await expect(page.locator('h2:has-text("PayPay決済")').first()).toBeVisible({ timeout: 10000 });
  });

  test('paypayStatus=disabledのとき「無効」と表示される', async ({ page }) => {
    await expect(page.locator('text=無効').first()).toBeVisible({ timeout: 10000 });
  });

  test('API取得失敗時に0%表示しない', async ({ page }) => {
    await page.route('**/api/backend/admin/tenant/fee-configs', async (route) => {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Internal Server Error' }) });
    });

    await page.reload();
    await page.waitForLoadState('networkidle');

    const body = await page.locator('body').innerText();
    expect(body).not.toMatch(/適用料率.*0%/);
    await expect(page.locator('text=取得できませんでした').first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Stripe決済設定画面（paypayStatus=available）', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page, { ...MOCK_FEE_DISPLAY, paypayStatus: 'available' });
  });

  test('paypayStatus=availableのとき「利用可能」と表示される', async ({ page }) => {
    await expect(page.locator('text=利用可能').first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Stripe決済設定画面（paypayStatus=capability_pending）', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page, { ...MOCK_FEE_DISPLAY, paypayStatus: 'capability_pending' });
  });

  test('paypayStatus=capability_pendingのとき「利用資格確認待ち」と表示される', async ({ page }) => {
    await expect(page.locator('text=利用資格確認待ち').first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Stripe決済設定画面（paypayStatus=unavailable）', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page, { ...MOCK_FEE_DISPLAY, paypayStatus: 'unavailable' });
  });

  test('paypayStatus=unavailableのとき「利用不可」と表示される', async ({ page }) => {
    await expect(page.locator('text=利用不可').first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Stripe決済設定画面（PayPayトグル）', () => {
  test('paypayStatus=availableのときトグルが表示される', async ({ page }) => {
    await setupPage(page, { ...MOCK_FEE_DISPLAY, paypayStatus: 'available', paypayWanted: false });
    await expect(page.locator('button[role="switch"]').first()).toBeVisible({ timeout: 10000 });
  });

  test('paypayStatus=disabledのときトグルが表示されない', async ({ page }) => {
    await setupPage(page, { ...MOCK_FEE_DISPLAY, paypayStatus: 'disabled', paypayWanted: false });
    await expect(page.locator('button[role="switch"]')).toHaveCount(0);
  });

  test('paypayStatus=availableでトグルをクリックするとAPIが呼ばれる', async ({ page }) => {
    let patchCalled = false;
    await setupPage(page, { ...MOCK_FEE_DISPLAY, paypayStatus: 'available', paypayWanted: false });
    await page.route('**/api/backend/admin/tenant/paypay', async (route) => {
      if (route.request().method() === 'PATCH') {
        patchCalled = true;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'test', paypayWanted: true }) });
      } else {
        await route.continue();
      }
    });
    await page.locator('button[role="switch"]').first().click();
    await page.waitForTimeout(500);
    expect(patchCalled).toBe(true);
  });

  test('paypayStatus=capability_pendingのとき案内文が表示される', async ({ page }) => {
    await setupPage(page, { ...MOCK_FEE_DISPLAY, paypayStatus: 'capability_pending', paypayWanted: false });
    await expect(page.locator('text=利用資格確認待ち').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('button[role="switch"]').first()).toBeVisible({ timeout: 10000 });
  });
});
