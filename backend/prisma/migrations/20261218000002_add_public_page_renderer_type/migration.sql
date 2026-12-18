-- AddColumn: renderer_type on public_pages
-- Nullable VARCHAR(40) - allowed values: 'comiu', 'fone', NULL (standard renderer)
ALTER TABLE "public_pages" ADD COLUMN IF NOT EXISTS "renderer_type" VARCHAR(40);
