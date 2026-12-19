-- Phase 4: Remove footerText column after all data migrated to dedicated columns
ALTER TABLE "public_pages" DROP COLUMN IF EXISTS "footer_text";
