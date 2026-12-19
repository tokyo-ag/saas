-- Phase 7/8/9: SEO index control, portal listing, tenant attributes, pickup items

-- Add SEO/portal control columns to tenants
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "is_index_allowed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "portal_listed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "tenant_attributes" TEXT[] NOT NULL DEFAULT '{}';

-- Backfill: grant index/portal to all tenants that currently have a published public page
-- (preserves current sitemap; free-plan new tenants start with false)
UPDATE "tenants" t
SET "is_index_allowed" = true,
    "portal_listed" = true
WHERE t.deleted_at IS NULL
  AND t.banned_at IS NULL
  AND EXISTS (
    SELECT 1 FROM "public_pages" pp
    WHERE pp.tenant_id = t.id
      AND pp.status = 'published'
  );

-- Pickup items table (Phase 9)
CREATE TABLE IF NOT EXISTS "pickup_items" (
  "id"         UUID          NOT NULL DEFAULT gen_random_uuid(),
  "item_type"  VARCHAR(20)   NOT NULL,
  "item_id"    VARCHAR(100),
  "active"     BOOLEAN       NOT NULL DEFAULT true,
  "sort_order" INTEGER       NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT "pickup_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "pickup_items_item_type_active_idx"
  ON "pickup_items"("item_type", "active");
