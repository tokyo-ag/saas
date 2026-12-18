'use strict';
// Phase 2-B: Backfill PublicPage.reserve_settings from footerText JSON
// Reads reserveActionStyle and reserveLineUrl (and legacy 'line' key) from footerText
// and writes them to the dedicated reserve_settings JSONB column.
//
// DRY_RUN=true (default) for preview, DRY_RUN=false to execute.
// Run: railway run npm run data:migrate:reserve-settings

const { Client } = require('pg');

const DRY_RUN = process.env.DRY_RUN !== 'false';

async function main() {
  const connectionString =
    process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('ERROR: DATABASE_PUBLIC_URL or DATABASE_URL is required');
    process.exit(1);
  }

  const client = new Client({ connectionString });
  await client.connect();

  console.log(`Phase 2-B reserve_settings backfill — DRY_RUN=${DRY_RUN}`);

  try {
    // Find all pages with footerText that have reserveActionStyle or reserveLineUrl/line set
    // and have no reserve_settings yet
    const { rows } = await client.query(`
      SELECT
        id,
        tenant_id,
        footer_text,
        reserve_settings,
        CASE
          WHEN footer_text IS JSON OBJECT
            THEN (footer_text::jsonb)->>'reserveActionStyle'
          ELSE NULL
        END AS raw_action_style,
        CASE
          WHEN footer_text IS JSON OBJECT
            THEN COALESCE(
              NULLIF(TRIM((footer_text::jsonb)->>'reserveLineUrl'), ''),
              NULLIF(TRIM((footer_text::jsonb)->>'line'), '')
            )
          ELSE NULL
        END AS raw_line_url
      FROM public_pages
      WHERE reserve_settings IS NULL
        AND footer_text IS NOT NULL
        AND footer_text IS JSON OBJECT
        AND (
          (footer_text::jsonb)->>'reserveActionStyle' IS NOT NULL
          OR NULLIF(TRIM((footer_text::jsonb)->>'reserveLineUrl'), '') IS NOT NULL
          OR NULLIF(TRIM((footer_text::jsonb)->>'line'), '') IS NOT NULL
        )
      ORDER BY tenant_id
    `);

    console.log(`Found ${rows.length} pages to migrate`);

    if (rows.length === 0) {
      console.log('Nothing to migrate.');
      return;
    }

    let updated = 0;
    let skipped = 0;

    for (const row of rows) {
      const actionStyle = row.raw_action_style || null;
      const lineUrl = row.raw_line_url || null;

      if (!actionStyle && !lineUrl) {
        skipped++;
        continue;
      }

      const reserveSettings = {
        ...(actionStyle ? { reserveActionStyle: actionStyle } : {}),
        ...(lineUrl ? { reserveLineUrl: lineUrl } : {}),
      };

      console.log(`  page ${row.id} (tenant ${row.tenant_id}): ${JSON.stringify(reserveSettings)}`);

      if (!DRY_RUN) {
        await client.query(
          `UPDATE public_pages SET reserve_settings = $1 WHERE id = $2`,
          [JSON.stringify(reserveSettings), row.id],
        );
      }

      updated++;
    }

    console.log(`\nSummary: ${updated} migrated, ${skipped} skipped (no data)`);
    if (DRY_RUN) {
      console.log('\nDRY_RUN=true — no changes written. Run with DRY_RUN=false to apply.');
    } else {
      console.log('Migration complete.');
    }
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('Migration failed:', e.message);
  process.exit(1);
});
