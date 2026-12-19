'use strict';
const { Client } = require('pg');

const DRY_RUN = process.env.DRY_RUN !== 'false';
const connectionString = process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_PUBLIC_URL or DATABASE_URL is required');
  process.exit(1);
}

async function main() {
  const client = new Client({ connectionString });
  await client.connect();
  console.log('Connected. DRY_RUN =', DRY_RUN);

  // 移行対象: contact_settings が NULL で footer_text に contactUrl または contact キーが存在するもの
  const selectSql = `
    SELECT id, tenant_id,
      CASE WHEN footer_text IS JSON OBJECT THEN (footer_text::jsonb)->>'contactUrl' ELSE NULL END AS raw_contact_url,
      CASE WHEN footer_text IS JSON OBJECT THEN (footer_text::jsonb)->>'contact' ELSE NULL END AS raw_contact_legacy,
      CASE WHEN footer_text IS JSON OBJECT THEN (footer_text::jsonb)->>'contactTitle' ELSE NULL END AS raw_title,
      CASE WHEN footer_text IS JSON OBJECT THEN (footer_text::jsonb)->>'contactLead' ELSE NULL END AS raw_lead,
      CASE WHEN footer_text IS JSON OBJECT THEN (footer_text::jsonb)->>'contactMessage' ELSE NULL END AS raw_message
    FROM public_pages
    WHERE contact_settings IS NULL
      AND footer_text IS NOT NULL
      AND footer_text IS JSON OBJECT
      AND (
        NULLIF(TRIM(COALESCE((footer_text::jsonb)->>'contactUrl', '')), '') IS NOT NULL
        OR NULLIF(TRIM(COALESCE((footer_text::jsonb)->>'contact', '')), '') IS NOT NULL
        OR NULLIF(TRIM(COALESCE((footer_text::jsonb)->>'contactTitle', '')), '') IS NOT NULL
      )
    ORDER BY tenant_id;
  `;

  const { rows } = await client.query(selectSql);
  console.log(`Found ${rows.length} rows to migrate`);

  for (const row of rows) {
    const contactUrl = (row.raw_contact_url?.trim() || row.raw_contact_legacy?.trim()) || null;
    const contactTitle = row.raw_title?.trim() || null;
    const contactLead = row.raw_lead?.trim() || null;
    const contactMessage = row.raw_message?.trim() || null;

    const cs = {};
    if (contactUrl) cs.contactUrl = contactUrl;
    if (contactTitle) cs.contactTitle = contactTitle;
    if (contactLead) cs.contactLead = contactLead;
    if (contactMessage) cs.contactMessage = contactMessage;

    console.log(`  ${row.tenant_id} → contactSettings: ${JSON.stringify(cs)}`);

    if (!DRY_RUN) {
      await client.query(
        'UPDATE public_pages SET contact_settings = $1 WHERE id = $2',
        [JSON.stringify(cs), row.id]
      );
    }
  }

  if (!DRY_RUN) {
    console.log(`Migrated ${rows.length} rows`);
  } else {
    console.log('DRY RUN complete. Set DRY_RUN=false to apply.');
  }

  await client.end();
}

main().catch((e) => {
  console.error('Migration failed:', e.message);
  process.exit(1);
});
