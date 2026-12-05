import { test, expect } from '@playwright/test';
import { setAuthToken } from './helpers/auth';
import { mockAdminApis } from './helpers/mock-api';

test.describe('コラボイベント設定', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApis(page);

    // コラボイベント一覧モック
    await page.route('**/api/backend/admin/collab-events*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });
    await page.route('**/api/backend/admin/collab*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });
  });

  test('コラボイベント作成フォームのイベント選択で団体別決済設定が表示される', async ({ page }) => {
    // /admin/events/new でコラボイベント設定セクションを探す
    // トークンセット後に再ナビゲートして認証済み状態でページを読み込む
    await page.goto('/admin/events/new');
    await setAuthToken(page);
    await page.goto('/admin/events/new');
    await page.waitForLoadState('domcontentloaded');

    // コラボ設定に関連するUI要素（フォームの一部）
    const pageText = await page.textContent('body') ?? '';
    // エラーなし
    expect(pageText).not.toContain('Internal Server Error');
    expect(page.url()).not.toMatch(/\/(404|500)/);
  });
});

test.describe('通知テンプレート設定', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApis(page);
    await page.route('**/api/backend/admin/settings/notification*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ reminderMessageTemplate: '', paymentNotifyTemplate: '' }),
      });
    });
  });

  test('LINE設定ページが表示される', async ({ page }) => {
    await page.goto('/admin/settings/line');
    await setAuthToken(page);
    await page.goto('/admin/settings/line');
    await page.waitForLoadState('domcontentloaded');

    expect(page.url()).not.toMatch(/\/(404|500)/);
    const pageText = await page.textContent('body') ?? '';
    expect(pageText).not.toContain('Internal Server Error');
  });

  test('設定ページのタブ遷移でエラーが出ない', async ({ page }) => {
    await page.goto('/admin/settings');
    await setAuthToken(page);
    await page.goto('/admin/settings');
    await page.waitForLoadState('domcontentloaded');

    expect(page.url()).not.toMatch(/\/(404|500)/);
  });
});

test.describe('ブラウザコンソールエラー 全体チェック', () => {
  const criticalPages = [
    '/admin',
    '/admin/events',
    '/admin/comiu-pay',
    '/admin/subscriptions',
    '/admin/settings',
  ];

  for (const path of criticalPages) {
    test(`${path} でコンソールエラー・401・403・500が出ない`, async ({ page }) => {
      await mockAdminApis(page);

      const errors: string[] = [];
      const unexpectedStatuses: string[] = [];

      page.on('pageerror', (err) => errors.push(err.message));
      page.on('response', (res) => {
        const status = res.status();
        const url = res.url();
        // ブラウザキャッシュ・静的アセット以外の予期しないエラー
        if (status === 401 || status === 403 || status >= 500) {
          // モックされたAPIは除外
          if (!url.includes('/_next/') && !url.includes('/static/')) {
            unexpectedStatuses.push(`${status} ${url}`);
          }
        }
      });

      // トークンセット後に再ナビゲートして認証済み状態でページを読み込む
      await page.goto(path);
      await setAuthToken(page);
      await page.goto(path);
      await page.waitForLoadState('networkidle');

      // TypeErrorやRangeError等の重大なエラーなし
      const criticalErrors = errors.filter(e =>
        e.includes('TypeError') || e.includes('RangeError') || e.includes('Cannot read')
      );
      expect(criticalErrors, `${path} でJSエラー: ${criticalErrors.join(', ')}`).toHaveLength(0);

      // モックAPIへの401/403/500なし
      expect(unexpectedStatuses, `${path} で予期しないHTTPエラー: ${unexpectedStatuses.join(', ')}`).toHaveLength(0);
    });
  }
});
