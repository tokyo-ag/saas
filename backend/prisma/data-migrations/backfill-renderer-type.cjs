'use strict';
/**
 * Phase 2-A: rendererType バックフィル
 * 対象: COMIU (53978920), F-ONE (45801967)
 * 実行: railway run npm run data:migrate:renderer-type
 *
 * 安全要件:
 *   - renderer_type が NULL のレコードのみ更新 (上書き禁止)
 *   - 許可値: 'comiu' | 'fone' のみ
 *   - IS JSON OBJECT + CASE式 で安全なJSON解析
 *   - トランザクション内で実行・検証
 *   - dry_run=true で事前確認
 *   - 冪等性: 再実行で UPDATE 0
 */

const { Client } = require('pg');

const DRY_RUN = process.env.DRY_RUN !== 'false'; // デフォルトはdry-run

// 移行対象テナントコードと期待するrendererType値
const TARGET_TENANTS = [
  { code: '53978920', name: 'COMIU', rendererType: 'comiu' },
  { code: '45801967', name: 'F-ONE', rendererType: 'fone' },
];

const ALLOWED_RENDERER_TYPES = new Set(['comiu', 'fone']);

// Railway環境変数から接続文字列を取得（認証情報をコードに埋め込まない）
const connectionString =
  process.env.DATABASE_PUBLIC_URL ||
  process.env.DATABASE_URL;

if (!connectionString) {
  console.error('[ERROR] DATABASE_PUBLIC_URL または DATABASE_URL が未設定です');
  process.exit(1);
}

async function main() {
  const client = new Client({ connectionString, ssl: connectionString.includes('railway.app') || connectionString.includes('rlwy.net') ? { rejectUnauthorized: false } : false });

  console.log('=== Phase 2-A rendererType バックフィル ===');
  console.log(`モード: ${DRY_RUN ? 'DRY-RUN (本番DB更新なし)' : 'EXECUTE (本番DB更新あり)'}`);
  console.log('対象テナント:', TARGET_TENANTS.map(t => `${t.name}(${t.code})`).join(', '));

  await client.connect();

  try {
    // 1. PostgreSQLバージョン確認
    const verRes = await client.query('SELECT version()');
    console.log('PostgreSQL:', verRes.rows[0].version.split(' ').slice(0, 2).join(' '));

    // 2. 現在のrenderer_type分布
    const distRes = await client.query(`
      SELECT renderer_type, COUNT(*)::int as cnt
      FROM public_pages
      GROUP BY renderer_type
      ORDER BY renderer_type NULLS FIRST
    `);
    console.log('\n[現在のrenderer_type分布]');
    distRes.rows.forEach(r => console.log(`  ${r.renderer_type ?? 'NULL'}: ${r.cnt}件`));

    // 3. 移行対象の確認（全テナント対象で実態を把握）
    const previewRes = await client.query(`
      SELECT
        t.code as tenant_code,
        t.name as tenant_name,
        pp.slug,
        pp.renderer_type as current_renderer_type,
        CASE
          WHEN pp.footer_text IS NULL OR pp.footer_text = '' THEN '__NO_FOOTER__'
          WHEN pp.footer_text IS JSON OBJECT
            THEN COALESCE((pp.footer_text::jsonb)->>'customRenderer', '__NO_CR_KEY__')
          ELSE '__BROKEN_JSON__'
        END as footer_custom_renderer
      FROM public_pages pp
      JOIN tenants t ON t.id = pp.tenant_id
      WHERE t.code = ANY($1::text[])
        AND pp.status = 'published'
        AND t.deleted_at IS NULL
      ORDER BY t.code
    `, [TARGET_TENANTS.map(t => t.code)]);

    console.log('\n[対象テナントの現在状態]');
    if (previewRes.rows.length === 0) {
      console.log('  ※ 対象テナントのpublicページが見つかりません');
    }
    previewRes.rows.forEach(r => {
      console.log(`  ${r.tenant_name}(${r.tenant_code}) slug=${r.slug}`);
      console.log(`    current renderer_type: ${r.current_renderer_type ?? 'NULL'}`);
      console.log(`    footer customRenderer: ${r.footer_custom_renderer}`);
    });

    // 4. 移行計画の生成
    const migrationPlan = [];
    for (const target of TARGET_TENANTS) {
      const rows = previewRes.rows.filter(r => r.tenant_code === target.code);
      for (const row of rows) {
        // renderer_typeが既に設定済みの場合はスキップ
        if (row.current_renderer_type !== null) {
          console.log(`\n  [SKIP] ${target.name}: renderer_type="${row.current_renderer_type}" 既設定 → 上書きしない`);
          continue;
        }
        // 許可値の確認
        if (!ALLOWED_RENDERER_TYPES.has(target.rendererType)) {
          console.error(`\n  [ERROR] ${target.name}: rendererType="${target.rendererType}" は許可値外`);
          process.exit(1);
        }
        migrationPlan.push({ ...row, newRendererType: target.rendererType, targetName: target.name });
      }
    }

    if (migrationPlan.length === 0) {
      console.log('\n[結果] 移行対象レコードなし（全テナントが既に設定済みまたはページなし）');
      await client.end();
      return;
    }

    console.log('\n[移行計画]');
    migrationPlan.forEach(p => {
      console.log(`  ${p.targetName}(${p.tenant_code}) slug=${p.slug}: NULL → "${p.newRendererType}"`);
    });

    if (DRY_RUN) {
      console.log('\n[DRY-RUN完了] 本番DB更新は行いませんでした');
      console.log('実行するには: DRY_RUN=false railway run npm run data:migrate:renderer-type');
      await client.end();
      return;
    }

    // 5. トランザクション内でバックフィル実行
    await client.query('BEGIN');
    let totalUpdated = 0;
    const auditLog = [];

    try {
      for (const target of TARGET_TENANTS) {
        const updateRes = await client.query(`
          UPDATE public_pages pp
          SET renderer_type = $1
          FROM tenants t
          WHERE pp.tenant_id = t.id
            AND t.code = $2
            AND pp.renderer_type IS NULL
            AND pp.status = 'published'
            AND t.deleted_at IS NULL
          RETURNING pp.id, pp.slug, pp.renderer_type
        `, [target.rendererType, target.code]);

        auditLog.push({
          tenant: target.name,
          code: target.code,
          updated: updateRes.rowCount,
          rows: updateRes.rows,
        });
        totalUpdated += updateRes.rowCount;
      }

      // 6. 更新後の検証
      const postRes = await client.query(`
        SELECT t.code, t.name, pp.slug, pp.renderer_type
        FROM public_pages pp
        JOIN tenants t ON t.id = pp.tenant_id
        WHERE t.code = ANY($1::text[])
          AND pp.status = 'published'
        ORDER BY t.code
      `, [TARGET_TENANTS.map(t => t.code)]);

      // 許可値以外が混入していないか確認
      const invalid = postRes.rows.filter(r => r.renderer_type && !ALLOWED_RENDERER_TYPES.has(r.renderer_type));
      if (invalid.length > 0) {
        console.error('[ERROR] 不正なrendererType値が検出されました:', JSON.stringify(invalid));
        await client.query('ROLLBACK');
        process.exit(1);
      }

      await client.query('COMMIT');

      console.log('\n[監査ログ]');
      auditLog.forEach(log => {
        console.log(`  ${log.tenant}(${log.code}): ${log.updated}件更新`);
        log.rows.forEach(r => console.log(`    id=${r.id} slug=${r.slug} → renderer_type="${r.renderer_type}"`));
      });

      console.log('\n[更新後の状態]');
      postRes.rows.forEach(r => {
        console.log(`  ${r.name}(${r.code}) slug=${r.slug} renderer_type="${r.renderer_type}"`);
      });

      console.log(`\n[完了] 合計 ${totalUpdated}件 更新しました`);

    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[ERROR] トランザクションをROLLBACKしました:', err.message);
      process.exit(1);
    }

  } finally {
    await client.end();
  }
}

main().catch(err => {
  console.error('[FATAL]', err.message);
  process.exit(1);
});
