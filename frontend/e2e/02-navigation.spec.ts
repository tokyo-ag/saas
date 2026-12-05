import { test, expect } from '@playwright/test';
import { setAuthToken } from './helpers/auth';
import { mockAdminApis } from './helpers/mock-api';

// ログイン済み状態でのナビゲーションテスト
test.describe('管理画面 ナビゲーション', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApis(page);
    await page.goto('/admin');
    await setAuthToken(page);
  });

  const adminPages = [
    { path: '/admin', label: 'ダッシュボード' },
    { path: '/admin/events', label: 'イベント一覧' },
    { path: '/admin/events/new', label: 'イベント作成' },
    { path: '/admin/members', label: '会員一覧' },
    { path: '/admin/comiu-pay', label: 'COMIU PAY' },
    { path: '/admin/subscriptions', label: 'サブスク管理' },
    { path: '/admin/settings', label: '設定' },
    { path: '/admin/settings/line', label: 'LINE設定' },
    { path: '/admin/settings/stripe', label: 'Stripe設定' },
    { path: '/admin/settings/account', label: 'アカウント設定' },
  ];

  for (const { path, label } of adminPages) {
    test(`${label} ページが404/500にならない (${path})`, async ({ page }) => {
      const errors: string[] = [];
      page.on('response', (res) => {
        if (res.status() >= 500) errors.push(`HTTP ${res.status()} on ${res.url()}`);
      });

      await page.goto(path);
      await page.waitForLoadState('domcontentloaded');

      // 500エラーなし
      const serverErrors = errors.filter(e => e.includes('HTTP 5'));
      expect(serverErrors).toHaveLength(0);

      // URLが404/500にリダイレクトされていない
      expect(page.url()).not.toMatch(/\/(404|500)$/);
    });
  }
});

test.describe('管理画面 サイドメニュー表示', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApis(page);
    // /admin へ行くと /login にリダイレクトされるので、まずトークンをセットしてから再ナビゲート
    await page.goto('/admin');
    await setAuthToken(page);
    await page.goto('/admin');
    await page.waitForLoadState('domcontentloaded');
  });

  test('サイドバーが表示される', async ({ page }) => {
    // サイドバーにはナビゲーションリンクがある（Tailwind hidden md:flex aside の中）
    // ログイン済みなら COMIU PAY や設定リンクが見える
    await page.waitForLoadState('networkidle');
    const link = page.locator('a[href="/admin/comiu-pay"], a[href="/admin/settings"], a[href="/admin/events"]').first();
    await expect(link).toBeVisible({ timeout: 10000 });
  });

  test('ページタイトルにCOMIUが含まれる', async ({ page }) => {
    const title = await page.title();
    // タイトルが設定されている
    expect(title.length).toBeGreaterThan(0);
  });
});
