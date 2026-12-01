ALTER TABLE "tenants" ADD COLUMN "payment_mode" VARCHAR(20) NOT NULL DEFAULT 'direct';
ALTER TABLE "tenants" ADD COLUMN "stripe_platform_fee_rate" DECIMAL(5,4);

-- BELL・ゆるばどは direct のまま（デフォルト）
-- FONEはtenant_keyに設定
UPDATE "tenants" SET "payment_mode" = 'tenant_key' WHERE name LIKE '%f→one%';
