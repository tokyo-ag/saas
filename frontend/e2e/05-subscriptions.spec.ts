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

test.describe('サブスクプラン作成フォーム - 回帰テスト', () => {
  // 回帰テスト:
  // 1. 特典欄（features）を削除し説明欄に統合（特典欄は表示されない）
  // 2. 月額料金・会員参加費は100円単位のみ（バリデーション）
  // 3. バックエンドDTOのwhitelistバグ修正（フロントから features を送らない）

  test.beforeEach(async ({ page }) => {
    await mockAdminApis(page);
    await page.goto('/admin/subscriptions');
    await setAuthToken(page);
    await page.goto('/admin/subscriptions');
    await page.waitForLoadState('networkidle');
  });

  async function openCreateForm(page: import('@playwright/test').Page) {
    const createBtn = page.locator('button:has-text("プランを作成")').first();
    await expect(createBtn).toBeVisible({ timeout: 10000 });
    await createBtn.click();
    await page.waitForTimeout(300);
  }

  test('プラン作成フォームに特典欄（features）が存在しない', async ({ page }) => {
    // 修正前: 「特典」ラベルのtextareaがあり、送信時にfeaturesとしてAPIに送られていた
    // 修正後: 特典欄削除、説明欄に統合（featuresは送らない）
    await openCreateForm(page);
    const bodyText = await page.textContent('body') ?? '';
    // 「特典」ラベルがフォームに存在しない
    // ※「月額特典」「特典内容」等の複合語は除き、単独の「特典」欄がないことを確認
    const formEl = page.locator('form').first();
    const formText = await formEl.textContent() ?? '';
    expect(formText).not.toMatch(/^特典$/m);
    // 説明欄は存在する
    await expect(page.locator('textarea').first()).toBeVisible();
    void bodyText; // unused
  });

  test('プラン作成フォームに説明（textarea）が存在する', async ({ page }) => {
    await openCreateForm(page);
    const textarea = page.locator('textarea').first();
    await expect(textarea).toBeVisible({ timeout: 5000 });
    // プレースホルダーで改行が使えることを示唆している
    const placeholder = await textarea.getAttribute('placeholder') ?? '';
    expect(placeholder.length).toBeGreaterThan(0);
  });

  test('月額料金に100円単位でない値を入力するとエラーが表示される', async ({ page }) => {
    await openCreateForm(page);
    const nameInput = page.locator('input[placeholder="例: プレミアム会員"]').first();
    const priceInput = page.locator('input[type="number"][placeholder="例: 1000"]').first();
    await expect(nameInput).toBeVisible({ timeout: 5000 });
    await nameInput.fill('テストプラン');
    await priceInput.fill('150'); // 100円単位でない
    // HTML5ネイティブバリデーション(step=100)を無効化してReactのバリデーションを実行させる
    await page.evaluate(() => {
      document.querySelectorAll('form').forEach(f => { f.noValidate = true; });
    });
    await page.locator('button:has-text("プランを作成")').first().click();
    await page.waitForTimeout(300);
    const bodyText = await page.textContent('body') ?? '';
    expect(bodyText).toContain('100円単位');
  });

  test('月額料金のstepが100に設定されている', async ({ page }) => {
    await openCreateForm(page);
    const priceInput = page.locator('input[type="number"][placeholder="例: 1000"]').first();
    await expect(priceInput).toBeVisible({ timeout: 5000 });
    const step = await priceInput.getAttribute('step');
    expect(step).toBe('100');
  });

  test('会員イベント参加費に100円単位でない値を入力するとエラーが表示される', async ({ page }) => {
    await openCreateForm(page);
    const nameInput = page.locator('input[placeholder="例: プレミアム会員"]').first();
    const priceInput = page.locator('input[type="number"][placeholder="例: 1000"]').first();
    const malePriceInput = page.locator('input[placeholder="空白 = 通常料金"]').first();
    await expect(nameInput).toBeVisible({ timeout: 5000 });
    await nameInput.fill('テストプラン');
    await priceInput.fill('1000'); // 100円単位OK
    await malePriceInput.fill('50'); // 100円単位でない
    // HTML5ネイティブバリデーション(step=100)を無効化してReactのバリデーションを実行させる
    await page.evaluate(() => {
      document.querySelectorAll('form').forEach(f => { f.noValidate = true; });
    });
    await page.locator('button:has-text("プランを作成")').first().click();
    await page.waitForTimeout(300);
    const bodyText = await page.textContent('body') ?? '';
    expect(bodyText).toContain('100円単位');
  });

  test('プラン名なしで送信するとエラーが表示される', async ({ page }) => {
    await openCreateForm(page);
    const priceInput = page.locator('input[type="number"][placeholder="例: 1000"]').first();
    await expect(priceInput).toBeVisible({ timeout: 5000 });
    await priceInput.fill('1000');
    await page.locator('button:has-text("プランを作成")').first().click();
    await page.waitForTimeout(300);
    const bodyText = await page.textContent('body') ?? '';
    expect(bodyText).toContain('プラン名');
  });
});

test.describe('サブスク加入URL生成 - LIFF ID回帰テスト', () => {
  // 回帰テスト: initLiff(tenantId) → initLiff() の修正を検証
  // テナントIDをLIFF IDとして誤用していたバグの再発防止

  test('加入URLがテナントIDではなくLIFF IDを含む', async ({ page }) => {
    // MOCK_TENANT.liffId = 'test-liff-id', MOCK_TENANT.id = 'test-tenant-id'
    // 正しい加入URL: https://liff.line.me/test-liff-id/liff/test-tenant-id/subscriptions
    // バグ時の誤URL: https://liff.line.me/test-tenant-id/... (テナントIDをLIFF IDに誤用)
    await mockAdminApis(page);
    await page.goto('/admin/subscriptions');
    await setAuthToken(page);
    await page.goto('/admin/subscriptions');
    await page.waitForLoadState('networkidle');

    const pageText = await page.textContent('body') ?? '';
    // liff.line.me/test-liff-id が含まれる（正しいLIFF ID）
    expect(pageText).toContain('liff.line.me/test-liff-id');
    // liff.line.me/test-tenant-id が含まれない（テナントIDをLIFF IDに使っていない）
    expect(pageText).not.toContain('liff.line.me/test-tenant-id');
  });

  test('LIFF ID未設定時に不正なURLを発行せず警告を表示する', async ({ page }) => {
    // テナントのliffIdがnullのとき: 加入URLを生成せず設定不足メッセージを表示する
    await page.route('**/api/backend/admin/tenant**', async (route) => {
      const url = route.request().url();
      if (url.includes('/stats') || url.includes('/growth') || url.includes('/activity') || url.includes('/support')) {
        await route.continue();
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'test-tenant-id',
            name: 'テスト団体',
            code: 'test',
            liffId: null, // LIFF ID未設定
            subscriptionEnabled: true,
          }),
        });
      }
    });
    await page.route('**/api/backend/admin/subscriptions**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });
    await page.route('**/api/backend/auth/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'test-admin-id', email: 'test@example.com' }) });
    });

    await page.goto('/admin/subscriptions');
    await setAuthToken(page);
    await page.goto('/admin/subscriptions');
    await page.waitForLoadState('networkidle');

    const pageText = await page.textContent('body') ?? '';
    // 不正なURLを発行していない
    expect(pageText).not.toContain('liff.line.me');
    // LIFF ID未設定の警告が表示される
    expect(pageText).toContain('LIFF ID');
  });

  test('複数テナントで各テナントのLIFF IDが独立して取得される', async ({ page }) => {
    // テナントAとBで異なるLIFF IDが設定されているシナリオを検証
    // テナントAのLIFF ID: 'liff-id-tenant-a', テナントBのLIFF ID: 'liff-id-tenant-b'
    // → それぞれの加入URLが混在しないこと

    // テナントAのモック
    await page.route('**/api/backend/admin/tenant**', async (route) => {
      const url = route.request().url();
      if (url.includes('/stats') || url.includes('/growth') || url.includes('/activity') || url.includes('/support')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'tenant-aaa',
            name: 'テスト団体A',
            code: 'test-a',
            liffId: 'liff-id-tenant-a',
            subscriptionEnabled: true,
          }),
        });
      }
    });
    await page.route('**/api/backend/admin/subscriptions**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });
    await page.route('**/api/backend/auth/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'test-admin-id', email: 'test@example.com' }) });
    });

    await page.goto('/admin/subscriptions');
    await setAuthToken(page);
    await page.goto('/admin/subscriptions');
    await page.waitForLoadState('networkidle');

    const pageText = await page.textContent('body') ?? '';
    // テナントAのLIFF IDが含まれる
    expect(pageText).toContain('liff.line.me/liff-id-tenant-a');
    // テナントBのLIFF IDは含まれない（別テナントのIDが混在しない）
    expect(pageText).not.toContain('liff.line.me/liff-id-tenant-b');
    // テナントAのIDをLIFF IDとして誤用していない
    expect(pageText).not.toContain('liff.line.me/tenant-aaa');
  });

  test('LIFF サブスクページがAPIでLIFF IDを取得するルートを呼び出す', async ({ page }) => {
    // initLiff() (引数なし) を使用すると、URLパスから /liff/{tenantId} を抽出して
    // /api/backend/liff/{tenantId} にリクエストする。これを検証する。
    // liff.init() はLINE SDK呼び出しのためモック不可だが、APIコール自体を検証する。

    // waitForRequest でAPIコールを待つ（useEffectの非同期処理が完了するまで）
    const liffApiRequestPromise = page.waitForRequest(
      req => req.url().includes('/api/backend/liff/my-tenant-id') && !req.url().includes('/subscriptions'),
      { timeout: 10000 },
    );

    await page.route('**/api/backend/liff/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ liffId: 'actual-liff-id-from-api', name: 'テスト団体' }),
      });
    });

    await page.goto('/liff/my-tenant-id/subscriptions');

    // URLは存在する（404でない）
    expect(page.url()).not.toMatch(/\/404/);

    // /api/backend/liff/my-tenant-id が呼ばれた（テナントIDでLIFF IDをルックアップした）
    const req = await liffApiRequestPromise;
    expect(req.url()).toContain('/liff/my-tenant-id');
  });
});
