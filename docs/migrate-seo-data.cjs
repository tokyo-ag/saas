/**
 * Phase 1 SEO データ移行スクリプト
 *
 * 用途: BELLの予約ページSEO設定をDB(Tenant.eventsSeoTitle/eventsSeoDescription)へ投入する。
 *      BELLのPublicPage.seoTitle/seoDescriptionが未設定の場合のみ投入する。
 *
 * 実行方法:
 *   railway run -- node docs/migrate-seo-data.cjs
 *   dry-runのみ確認する場合:
 *   DRY_RUN=1 railway run -- node docs/migrate-seo-data.cjs
 *
 * ロールバック:
 *   対象フィールドをNULLに戻す場合:
 *   railway run -- node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.tenant.updateMany({where:{code:'11221185'},data:{eventsSeoTitle:null,eventsSeoDescription:null}}).then(r=>{console.log('reset',r);p.\$disconnect();})"
 */

'use strict';
const { PrismaClient } = require('@prisma/client');

const DRY_RUN = process.env.DRY_RUN === '1';
const p = new PrismaClient();

// 現在の本番公開SEO値（baselines取得済み）
const BELL_EVENTS_SEO = {
  eventsSeoTitle: 'イベント予約・開催スケジュール｜インカレサークルBELL',
  eventsSeoDescription:
    'インカレサークルBELLのイベント予約ページ。学生交流会、バスケ、バドミントンなどの開催日程・参加料金・空き状況を確認し、イベントへの参加予約ができます。',
};

const BELL_CLUBS_SEO = {
  seoTitle: 'インカレサークルBELL公式サイト｜東京の学生交流・スポーツサークル',
  seoDescription:
    '東京を中心に活動するインカレサークルBELLの公式サイト。大学生・短大生・専門学生を対象に、学生交流会やスポーツイベントを開催。活動内容・口コミ・参加方法をご紹介します。',
};

async function main() {
  console.log(DRY_RUN ? '[DRY RUN] 変更は行いません' : '[EXECUTE] DB更新を実行します');

  // --- 1. 移行前バックアップ ---
  const bellTenant = await p.tenant.findFirst({
    where: { code: '11221185' },
    select: { id: true, eventsSeoTitle: true, eventsSeoDescription: true },
  });
  if (!bellTenant) {
    console.error('ERROR: BELL tenant (code=11221185) が見つかりません');
    process.exit(1);
  }
  console.log('[BACKUP] Tenant.eventsSeoTitle:', bellTenant.eventsSeoTitle);
  console.log('[BACKUP] Tenant.eventsSeoDescription:', bellTenant.eventsSeoDescription);

  const bellPage = await p.publicPage.findFirst({
    where: { tenantCode: '11221185', slug: 'bell' },
    select: { id: true, seoTitle: true, seoDescription: true },
  });
  console.log('[BACKUP] PublicPage.seoTitle:', bellPage?.seoTitle);
  console.log('[BACKUP] PublicPage.seoDescription:', bellPage?.seoDescription);

  // --- 2. Tenant.eventsSeoTitle/eventsSeoDescription 投入（未設定の場合のみ） ---
  if (!bellTenant.eventsSeoTitle) {
    console.log('[ACTION] Tenant.eventsSeoTitle を投入します:', BELL_EVENTS_SEO.eventsSeoTitle);
    if (!DRY_RUN) {
      await p.tenant.update({
        where: { id: bellTenant.id },
        data: { eventsSeoTitle: BELL_EVENTS_SEO.eventsSeoTitle },
      });
    }
  } else {
    console.log('[SKIP] Tenant.eventsSeoTitle は既に設定済みです。上書きしません。');
  }

  if (!bellTenant.eventsSeoDescription) {
    console.log('[ACTION] Tenant.eventsSeoDescription を投入します:', BELL_EVENTS_SEO.eventsSeoDescription);
    if (!DRY_RUN) {
      await p.tenant.update({
        where: { id: bellTenant.id },
        data: { eventsSeoDescription: BELL_EVENTS_SEO.eventsSeoDescription },
      });
    }
  } else {
    console.log('[SKIP] Tenant.eventsSeoDescription は既に設定済みです。上書きしません。');
  }

  // --- 3. PublicPage.seoTitle/seoDescription 投入（未設定の場合のみ） ---
  if (bellPage && !bellPage.seoTitle) {
    console.log('[ACTION] PublicPage.seoTitle を投入します:', BELL_CLUBS_SEO.seoTitle);
    if (!DRY_RUN) {
      await p.publicPage.update({
        where: { id: bellPage.id },
        data: {
          seoTitle: BELL_CLUBS_SEO.seoTitle,
          seoDescription: BELL_CLUBS_SEO.seoDescription,
        },
      });
    }
  } else {
    console.log('[SKIP] PublicPage.seoTitle は既に設定済みです。上書きしません。値:', bellPage?.seoTitle);
  }

  // --- 4. 移行後の確認 ---
  if (!DRY_RUN) {
    const after = await p.tenant.findFirst({
      where: { code: '11221185' },
      select: { eventsSeoTitle: true, eventsSeoDescription: true },
    });
    console.log('[VERIFY] Tenant.eventsSeoTitle:', after?.eventsSeoTitle);
    console.log('[VERIFY] Tenant.eventsSeoDescription:', after?.eventsSeoDescription);
  }

  console.log(DRY_RUN ? '[DRY RUN 完了] 変更はありません' : '[完了] 移行が完了しました');
  await p.$disconnect();
}

main().catch((e) => {
  console.error('ERROR:', e.message);
  p.$disconnect();
  process.exit(1);
});
