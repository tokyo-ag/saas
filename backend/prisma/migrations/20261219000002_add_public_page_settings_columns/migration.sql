-- Phase 2-D: Add dedicated settings columns to public_pages
ALTER TABLE "public_pages"
  ADD COLUMN IF NOT EXISTS "navigation_settings" JSONB,
  ADD COLUMN IF NOT EXISTS "design_settings" JSONB,
  ADD COLUMN IF NOT EXISTS "section_settings" JSONB,
  ADD COLUMN IF NOT EXISTS "social_settings" JSONB;
