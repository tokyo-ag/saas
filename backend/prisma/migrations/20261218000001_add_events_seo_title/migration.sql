-- AddColumn (IF NOT EXISTS: safe if already applied to production)
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "events_seo_title" VARCHAR(160);