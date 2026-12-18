-- AddColumn: reserve_settings on public_pages
-- Nullable JSONB for dedicated reserve action settings (reserveActionStyle, reserveLineUrl)
-- Extracted from footerText JSON blob for Phase 2-B responsibility separation
ALTER TABLE "public_pages" ADD COLUMN IF NOT EXISTS "reserve_settings" JSONB;
