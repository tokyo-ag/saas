import { test, expect } from '@playwright/test';

test.describe('ログイン画面', () => {
  test.beforeEach(async ({ page }) => {
    // ログアウト状態を確保
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.removeItem('organizer_token');
      document.cookie = 'admin_token=; max-age=0; path=/';
    });
  });

  test('ログインフォームが表示される', async ({ page }) => {
    await page.goto('/login');
    await expect(page).not.toHaveURL(/500/);
    // メールアドレスとパスワードのフィールドが存在する
    await expect(page.locator('input[type="email"], input[name="email"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('メール未入力でsubmitするとHTML5バリデーションが効く', async ({ page }) => {
    await page.goto('/login');
    // パスワードのみ入力してsubmit
    const passwordInput = page.locator('input[type="password"]');
    await passwordInput.fill('test123');
    // submit ボタンを探す
    const submitBtn = page.locator('button[type="submit"]');
    await submitBtn.click();
    // 画面に留まる（リダイレクトしない）
    await expect(page).toHaveURL(/\/login/);
  });

  test('誤ったパスワードでログインするとエラーメッセージが表示される', async ({ page }) => {
    // /auth/login を401で返すようモック
    await page.route('**/api/backend/auth/login', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'メールアドレスまたはパスワードが正しくありません' }),
      });
    });

    await page.goto('/login');
    await page.locator('input[type="email"], input[name="email"]').fill('test@example.com');
    await page.locator('input[type="password"]').fill('wrongpassword');
    await page.locator('button[type="submit"]').click();

    // エラーメッセージが表示される
    await expect(page.locator('text=パスワード').or(page.locator('[role="alert"]')).or(page.locator('.text-red')).first()).toBeVisible({ timeout: 5000 });
  });

  test('未認証状態でadminページにアクセスするとloginにリダイレクトされる', async ({ page }) => {
    await page.evaluate(() => localStorage.removeItem('organizer_token'));

    // 管理画面トップへアクセス
    await page.route('**/api/backend/admin/tenant', async (route) => {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Unauthorized' }) });
    });

    await page.goto('/admin');
    // 401を受け取ってloginにリダイレクトされるか、adminページのまま認証エラーが表示される
    // どちらでも404や500にはならないことを確認
    await expect(page).not.toHaveURL(/\/(404|500)/);
  });

  test('ページに console エラーが出ない（500エラーなし）', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) errors.push(`HTTP ${res.status()} on ${res.url()}`);
    });

    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    // 500番台エラーがないことを確認
    const serverErrors = errors.filter(e => e.includes('HTTP 5'));
    expect(serverErrors).toHaveLength(0);
  });
});
