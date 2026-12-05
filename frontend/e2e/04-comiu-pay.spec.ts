import { test, expect } from '@playwright/test';
import { setAuthToken } from './helpers/auth';
import { mockAdminApis } from './helpers/mock-api';

test.describe('COMIU PAY 全タブ', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApis(page);
    // comiu-pay** ルートは mockAdminApis で登録済み（payments は {payments:[],total:0} を返す）
    // 追加ルートは不要（後から登録するとより高優先度になりモックが上書きされる）

    // トークンセット後に再ナビゲートして認証済み状態でページを読み込む
    await page.goto('/admin/comiu-pay');
    await setAuthToken(page);
    await page.goto('/admin/comiu-pay');
    // networkidle を待ってReact hydrationを完了させてからテスト実行
    await page.waitForLoadState('networkidle');
  });

  test('COMIU PAY ページが正常に表示される', async ({ page }) => {
    expect(page.url()).not.toMatch(/\/(404|500)/);
    await expect(page.locator('body')).toBeVisible();
  });

  // comiu-pay/page.tsx: TABS = ['概要', 'イベント事前決済', '手動決済リンク', '決済履歴', '返金管理']
  const tabs = ['概要', 'イベント事前決済', '手動決済リンク', '決済履歴', '返金管理'];

  for (const tabLabel of tabs) {
    test(`「${tabLabel}」タブをクリックしてもエラーにならない`, async ({ page }) => {
      const tab = page.locator(`button:has-text("${tabLabel}")`).first();
      await expect(tab).toBeVisible({ timeout: 10000 });
      await tab.click();
      // SPA タブ切り替えは navigationを発生させないので waitForNavigation は使わない
      await page.waitForTimeout(500);
      // 500エラーにならない（URLは変わらない）
      expect(page.url()).not.toMatch(/\/(500)/);
      // ページがまだ表示されている
      await expect(page.locator('body')).toBeVisible();
    });
  }

  test('1500円の決済リンク発行フォームが存在する', async ({ page }) => {
    // comiu-pay/page.tsx: "手動決済リンク" タブ内に金額入力フィールド(placeholder="1500")がある
    const linkTab = page.locator('button:has-text("手動決済リンク")').first();
    await expect(linkTab).toBeVisible({ timeout: 10000 });
    await linkTab.click();
    await page.waitForLoadState('domcontentloaded');

    const amountInput = page.locator('input[type="number"][placeholder="1500"]').first();
    await expect(amountInput).toBeVisible({ timeout: 5000 });
    await amountInput.fill('1500');
    const val = await amountInput.inputValue();
    expect(val).toBe('1500');
  });

  test('概要タブ: 手数料内訳セクションが表示される', async ({ page }) => {
    // モックは totalGross: 10000 を返すため手数料内訳セクションが表示される
    await expect(page.locator('p:has-text("手数料内訳")')).toBeVisible({ timeout: 10000 });
  });

  test('概要タブ: 純受取額が表示される', async ({ page }) => {
    // span要素でレンダリング
    await expect(page.locator('span:has-text("純受取額")').first()).toBeVisible({ timeout: 10000 });
  });

  test('概要タブ: Stripe手数料行が表示される', async ({ page }) => {
    await expect(page.locator('span:has-text("Stripe手数料")')).toBeVisible({ timeout: 10000 });
  });

  test('概要タブ: COMIU手数料行が表示される', async ({ page }) => {
    await expect(page.locator('span:has-text("COMIU手数料")')).toBeVisible({ timeout: 10000 });
  });
});
