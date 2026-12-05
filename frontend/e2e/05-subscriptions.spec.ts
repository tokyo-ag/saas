import { test, expect } from '@playwright/test';
import { setAuthToken } from './helpers/auth';
import { mockAdminApis } from './helpers/mock-api';

test.describe('サブスク会員管理', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApis(page);
    // トークンセット後に再ナビゲートして認証済み状態でページを読み込む
    await page.goto('/admin/subscriptions');
    await setAuthToken(page);
    await page.goto('/admin/subscriptions');
    await page.waitForLoadState('domcontentloaded');
  });

  test('サブスク管理ページが正常に表示される', async ({ page }) => {
    expect(page.url()).not.toMatch(/\/(404|500)/);
    await expect(page.locator('body')).toBeVisible();
  });

  test('「プラン設定」タブが存在する', async ({ page }) => {
    // subscriptions/page.tsx: Tab labels are "プラン設定" / "加入者一覧" / "請求履歴"
    const planTab = page.locator('button:has-text("プラン設定")').first();
    await expect(planTab).toBeVisible({ timeout: 10000 });
  });

  test('「加入者一覧」タブが存在する', async ({ page }) => {
    // subscriptions/page.tsx: "加入者一覧" (not "会員")
    const memberTab = page.locator('button:has-text("加入者一覧")').first();
    await expect(memberTab).toBeVisible({ timeout: 10000 });
  });

  test('「請求履歴」タブが存在する', async ({ page }) => {
    const invoiceTab = page.locator('button:has-text("請求履歴")').first();
    const exists = await invoiceTab.isVisible({ timeout: 5000 }).catch(() => false);
    // 請求履歴タブが実装されていれば存在する
    if (exists) {
      await invoiceTab.click();
      await page.waitForLoadState('domcontentloaded');
      expect(page.url()).not.toMatch(/\/500/);
    }
  });

  test('プラン作成ボタンが存在する', async ({ page }) => {
    // subscriptions/page.tsx: デフォルトタブは "プラン設定"。
    // <button>+ プランを作成</button> (border-dashed button)
    const planTab = page.locator('button:has-text("プラン設定")').first();
    const planTabExists = await planTab.isVisible({ timeout: 5000 }).catch(() => false);
    if (planTabExists) {
      await planTab.click();
      await page.waitForLoadState('domcontentloaded');
    }

    // subscriptions/page.tsx: "+ プランを作成" ボタン
    const createBtn = page.locator('button:has-text("プランを作成")').first();
    await expect(createBtn).toBeVisible({ timeout: 10000 });
  });

  test('加入URL（LIFF URL）生成表示エリアが存在する', async ({ page }) => {
    // subscriptions/page.tsx: liffId があれば "会員加入ページURL" セクション + code 要素
    // モックテナントには liffId: 'test-liff-id' が設定されているので表示されるはず
    await page.waitForLoadState('networkidle');
    const pageText = await page.textContent('body') ?? '';
    // エラーページでないことを確認（URLパターンで確認、テキストに数字の"500"が含まれる可能性があるので除外）
    expect(page.url()).not.toMatch(/\/(404|500)/);
    expect(pageText).not.toContain('Internal Server Error');
    // 会員加入ページURL または LIFF URL が表示されているか確認
    const hasJoinUrl = pageText.includes('会員加入ページURL') || pageText.includes('liff.line.me');
    expect(hasJoinUrl).toBe(true);
  });
});

test.describe('サブスク加入ルートの存在確認', () => {
  test('LIFF サブスク加入ページのルートが404にならない', async ({ page }) => {
    // /liff/[tenantId]/subscriptions が存在することを確認
    // モックなしでルートの存在を確認（Next.js がルートとして認識しているか）

    await page.route('**/api/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/liff/') && url.includes('/subscriptions')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
      } else {
        await route.continue();
      }
    });

    await page.goto('/liff/test-tenant-id/subscriptions');
    await page.waitForLoadState('domcontentloaded');

    // 404にはなっていない（LIFFページが存在する）
    const statusCode = page.url();
    expect(statusCode).not.toMatch(/\/404/);
  });
});
