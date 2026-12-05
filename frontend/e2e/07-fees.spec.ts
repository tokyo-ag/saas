import { test, expect } from '@playwright/test';
import { mockSuperadminApis } from './helpers/mock-api';
import { setSuperadminToken } from './helpers/auth';

test.describe('スーパー管理画面 / 手数料設定ページ', () => {
  test.beforeEach(async ({ page }) => {
    await mockSuperadminApis(page);
    // 1. ログインページに行き、スーパー管理者トークンをセット
    await page.goto('/superadmin/login');
    await setSuperadminToken(page);
    // 2. feesページに再ナビ（トークン確認でready=true）
    await page.goto('/superadmin/fees');
    await page.waitForLoadState('networkidle');
  });

  test('手数料設定ページが正常に表示される', async ({ page }) => {
    expect(page.url()).not.toMatch(/\/(404|500)/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('3つのタブ（料率設定・変更履歴・収益レポート）が表示される', async ({ page }) => {
    await expect(page.locator('button:has-text("料率設定")')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('button:has-text("変更履歴")')).toBeVisible();
    await expect(page.locator('button:has-text("収益レポート")')).toBeVisible();
  });

  test('料率設定タブ: グローバルデフォルト行が表示される', async ({ page }) => {
    // 料率設定はデフォルトタブ
    await expect(page.locator('body')).toBeVisible();
    // グローバルデフォルトの見出し
    await expect(page.locator('p:has-text("グローバルデフォルト")')).toBeVisible({ timeout: 10000 });
  });

  test('料率設定タブ: event_advance / payment_link / subscription の行が表示される', async ({ page }) => {
    await expect(page.locator('p:has-text("イベント事前決済")').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('p:has-text("手動決済リンク")').first()).toBeVisible();
    await expect(page.locator('p:has-text("サブスク")').first()).toBeVisible();
  });

  test('変更履歴タブに切り替えられる', async ({ page }) => {
    const histTab = page.locator('button:has-text("変更履歴")').first();
    await histTab.click();
    await page.waitForTimeout(500);
    expect(page.url()).not.toMatch(/\/500/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('収益レポートタブ: 開始日・終了日・集計ボタンが存在する', async ({ page }) => {
    const reportTab = page.locator('button:has-text("収益レポート")').first();
    await reportTab.click();
    await page.waitForTimeout(500);
    await expect(page.locator('input[type="date"]').first()).toBeVisible({ timeout: 5000 });
    await expect(page.locator('button:has-text("集計")')).toBeVisible();
  });

  test('収益レポートタブ: COMIU手数料収入が表示される', async ({ page }) => {
    const reportTab = page.locator('button:has-text("収益レポート")').first();
    await reportTab.click();
    await page.waitForLoadState('networkidle');
    // モックは totalApplicationFee: 9000 を返す
    await expect(page.locator('body')).toBeVisible();
    // 金額表示
    await expect(page.locator('p:has-text("COMIU手数料収入")')).toBeVisible({ timeout: 10000 });
  });
});
