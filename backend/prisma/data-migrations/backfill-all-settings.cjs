'use strict';
const { Client } = require('pg');

const DRY_RUN = process.env.DRY_RUN !== 'false';
const connectionString = process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;
if (!connectionString) { console.error('DATABASE_PUBLIC_URL or DATABASE_URL required'); process.exit(1); }

// Keys extracted into each dedicated column (Phase 2-D)
const NAV_KEYS = ['navHiddenKeys','navOrder','customNavButtons','aboutUrl','reserveUrl','blogUrl','navButtonTextColor'];
const DESIGN_KEYS = ['bodyTextColor','footerTextColor','globalBorderColor','globalBorderWidth','globalRadius','reserveButtonBgColor','reserveButtonBorderColor','reserveButtonTextColor','reserveEventCardBg','reserveEventDateColor','reserveEventMetaColor','reserveEventTitleColor','reserveLeadColor','reserveTitleColor','reviewsTitleColor','reviewsLeadColor','blogTitleColor','blogLeadColor','blogPostCardBg','blogPostTitleColor'];
const SECTION_KEYS = ['sectionOrder','contentOrder','blockOrder','displayFields','heroOutsideKeys','titleLogoLayout','subtitleHeroX','subtitleHeroY','slugLocked','reserveTitle','reserveLead','reviewsEnabled','reviewsLabel','reviewsTitle','reviewsLead','blogTitle','blogLead'];
const SOCIAL_KEYS = ['instagram','x','footerLine'];

function pickKeys(obj, keys) {
  const result = {};
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') result[k] = obj[k];
  }
  return Object.keys(result).length > 0 ? result : null;
}

async function main() {
  const client = new Client({ connectionString });
  await client.connect();
  console.log('Connected. DRY_RUN =', DRY_RUN);

  const { rows } = await client.query(
    `SELECT id, tenant_id, footer_text FROM public_pages
     WHERE footer_text IS NOT NULL AND footer_text IS JSON OBJECT
       AND (navigation_settings IS NULL OR design_settings IS NULL OR section_settings IS NULL OR social_settings IS NULL)
     ORDER BY tenant_id`
  );
  console.log(`Found ${rows.length} rows to process`);

  let updated = 0;
  for (const row of rows) {
    let ft;
    try { ft = JSON.parse(row.footer_text); } catch { continue; }

    const navS = pickKeys(ft, NAV_KEYS);
    const desS = pickKeys(ft, DESIGN_KEYS);
    const secS = pickKeys(ft, SECTION_KEYS);
    const socS = pickKeys(ft, SOCIAL_KEYS);

    console.log(`  ${row.tenant_id} nav=${navS?'y':'n'} des=${desS?'y':'n'} sec=${secS?'y':'n'} soc=${socS?'y':'n'}`);

    if (!DRY_RUN) {
      await client.query(
        `UPDATE public_pages SET
          navigation_settings = COALESCE(navigation_settings, $1::jsonb),
          design_settings = COALESCE(design_settings, $2::jsonb),
          section_settings = COALESCE(section_settings, $3::jsonb),
          social_settings = COALESCE(social_settings, $4::jsonb)
         WHERE id = $5`,
        [navS ? JSON.stringify(navS) : null, desS ? JSON.stringify(desS) : null,
         secS ? JSON.stringify(secS) : null, socS ? JSON.stringify(socS) : null, row.id]
      );
      updated++;
    }
  }

  if (DRY_RUN) { console.log('DRY RUN complete. Set DRY_RUN=false to apply.'); }
  else { console.log(`Updated ${updated} rows`); }
  await client.end();
}

main().catch(e => { console.error('Migration failed:', e.message); process.exit(1); });
