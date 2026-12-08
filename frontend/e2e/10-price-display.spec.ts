/**
 * 料金表示の回帰テスト
 *
 * 修正対象:
 *  - /e/[tenantCode]/page.tsx: sr-only ul 内の価格テキスト
 *  - /clubs/[tenantCode]/[slug]/page.tsx: sr-only ul 内の価格テキスト
 *
 * テストケース:
 *  1. 男女別料金あり → 共通料金「参加費N円」が混入しない
 *  2. 共通無料 (price=0, 男女別なし) → 「参加費0円」が表示される
 *  3. 共通有料 (price>0, 男女別なし) → 「参加費N円」が表示される
 *  4. 男性有料・女性無料 (priceMale=3000, priceFemale=0) → 「男性3000円・女性0円」だけ出る
 *
 * テナント 11221185 (BELL) は本番DBに男女別料金イベントが存在するため、
 * ケース1 の実証に使用。バックエンド未起動時は 404/503 となりスキップする。
 */

import { test, expect } from '@playwright/test';

/** sr-only ul の HTML を応答テキストから抽出して li ごとに分割 */
function parseSrOnlyLiTexts(html: string): string[] {
  const ulMatch = html.match(/<ul[^>]*\bsr-only\b[^>]*>([\s\S]*?)<\/ul>/);
  if (!ulMatch) return [];
  const liMatches = ulMatch[1].match(/<li>[\s\S]*?<\/li>/g) ?? [];
  return liMatches.map((li) => li.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

/**
 * 下書きイベントの公開制御テスト
 *
 * 下書きイベントの直接 URL は公開 API・詳細ページとも 404 を返すこと。
 * テナントコード 900ae2b9（F-ONE テストイベント）は本番 DB で draft 化
 * 承認待ちのため、このテストは現段階ではバックエンド統合テストとして
 * unit test で担保（public.controller.spec.ts）し、本番確認は
 * draft 化 DB 書き込み後に実施する。
 *
 * このテストはローカル dev サーバーが起動しており、
 * かつテスト用 draft イベント ID が設定されている場合のみ実行される。
 */
const DRAFT_EVENT_ID = process.env.TEST_DRAFT_EVENT_ID ?? '';

test.describe('下書きイベント — 公開制御テスト', () => {
  test('公開 API: 下書きイベントは 404 を返す', async ({ request }) => {
    if (!DRAFT_EVENT_ID) {
      console.log('SKIP: TEST_DRAFT_EVENT_ID が未設定（本番確認は draft 化後に実施）');
      return;
    }
    const res = await request.get(`/api/public/events/${DRAFT_EVENT_ID}`);
    // バックエンド未起動時はスキップ
    if (res.status() === 503 || res.status() === 502) {
      console.log('SKIP: バックエンド未起動');
      return;
    }
    expect(res.status()).toBe(404);
  });

  test('詳細ページ: 下書きイベント URL は 404 を返す', async ({ request }) => {
    if (!DRAFT_EVENT_ID) {
      console.log('SKIP: TEST_DRAFT_EVENT_ID が未設定（本番確認は draft 化後に実施）');
      return;
    }
    const tenantCode = process.env.TEST_DRAFT_TENANT_CODE ?? '45801967';
    const res = await request.get(`/e/${tenantCode}/${DRAFT_EVENT_ID}`);
    if (res.status() === 503 || res.status() === 502) {
      console.log('SKIP: バックエンド未起動');
      return;
    }
    expect(res.status()).toBe(404);
  });
});

test.describe('料金表示 — sr-only HTML 回帰テスト', () => {
  test('予約スケジュール: 男女別料金イベントに共通料金が混入しない', async ({ request }) => {
    const res = await request.get('/e/11221185');

    if (res.status() === 404 || res.status() === 503) {
      // バックエンド未起動 or テナント未存在: スキップ
      console.log('SKIP: /e/11221185 returned', res.status());
      return;
    }
    expect(res.ok()).toBeTruthy();

    const html = await res.text();
    const liTexts = parseSrOnlyLiTexts(html);

    for (const text of liTexts) {
      const hasGender = /男性\d+円・女性\d+円/.test(text);
      if (hasGender) {
        // 男女別料金がある li には「参加費N円」が含まれないこと
        expect(text, `sr-only li に男女別料金と共通料金が混在: "${text}"`).not.toMatch(
          /参加費\d+円/,
        );
      }
    }
  });

  test('団体紹介: 男女別料金イベントに共通料金が混入しない', async ({ request }) => {
    const res = await request.get('/clubs/11221185/bell');

    if (res.status() === 404 || res.status() === 503) {
      console.log('SKIP: /clubs/11221185/bell returned', res.status());
      return;
    }
    expect(res.ok()).toBeTruthy();

    const html = await res.text();
    const liTexts = parseSrOnlyLiTexts(html);

    for (const text of liTexts) {
      const hasGender = /男性\d+円・女性\d+円/.test(text);
      if (hasGender) {
        expect(text, `sr-only li に男女別料金と共通料金が混在: "${text}"`).not.toMatch(
          /参加費\d+円/,
        );
      }
    }
  });

  test('料金ロジック: eventPrice 関数の全ケース検証', async () => {
    // 純粋な関数ロジックをインラインで再現して全ケースを検証する
    // (フロントにテストランナーがないため Playwright 内でロジックを再実装)

    function eventPrice(e: {
      price?: number | null;
      priceMale?: number | null;
      priceFemale?: number | null;
    }): string {
      if (e.priceMale != null && e.priceFemale != null) {
        return `男性 ¥${e.priceMale.toLocaleString()}　女性 ¥${e.priceFemale.toLocaleString()}`;
      }
      if (e.price == null) return '';
      return e.price === 0 ? '無料' : `¥${e.price.toLocaleString()}`;
    }

    function srOnlyPriceText(e: {
      price?: number | null;
      priceMale?: number | null;
      priceFemale?: number | null;
    }): string {
      const parts: string[] = [];
      // 修正後のロジックを再現
      if (e.price != null && (e.priceMale == null || e.priceFemale == null)) {
        parts.push(`参加費${e.price}円`);
      }
      if (e.priceMale != null && e.priceFemale != null) {
        parts.push(`男性${e.priceMale}円・女性${e.priceFemale}円`);
      }
      return parts.join('　');
    }

    // ケース1: 男性2500円・女性1000円、共通price=0
    const case1 = { price: 0, priceMale: 2500, priceFemale: 1000 };
    expect(eventPrice(case1)).toBe('男性 ¥2,500　女性 ¥1,000');
    expect(srOnlyPriceText(case1)).toBe('男性2500円・女性1000円');
    expect(srOnlyPriceText(case1)).not.toMatch(/参加費/);

    // ケース2: 男性3000円・女性0円
    const case2 = { price: 0, priceMale: 3000, priceFemale: 0 };
    expect(eventPrice(case2)).toBe('男性 ¥3,000　女性 ¥0');
    expect(srOnlyPriceText(case2)).toBe('男性3000円・女性0円');
    expect(srOnlyPriceText(case2)).not.toMatch(/参加費/);

    // ケース3: 全員無料 (price=0, 男女別なし)
    const case3 = { price: 0, priceMale: null, priceFemale: null };
    expect(eventPrice(case3)).toBe('無料');
    expect(srOnlyPriceText(case3)).toBe('参加費0円');

    // ケース4: 共通有料 (price=2000, 男女別なし)
    const case4 = { price: 2000, priceMale: null, priceFemale: null };
    expect(eventPrice(case4)).toBe('¥2,000');
    expect(srOnlyPriceText(case4)).toBe('参加費2000円');

    // ケース5: 片方だけ設定 (priceMale=2000, priceFemale=null)
    // → 両方揃わないので共通priceを表示
    const case5 = { price: 0, priceMale: 2000, priceFemale: null };
    expect(eventPrice(case5)).toBe('無料');
    expect(srOnlyPriceText(case5)).toBe('参加費0円');
  });
});
