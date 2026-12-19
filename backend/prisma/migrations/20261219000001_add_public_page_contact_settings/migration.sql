-- AddColumn: contact_settings on public_pages
ALTER TABLE "public_pages" ADD COLUMN IF NOT EXISTS "contact_settings" JSONB;
