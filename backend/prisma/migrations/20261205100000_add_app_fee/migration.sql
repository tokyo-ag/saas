-- Application Fee設定テーブル
-- tenant_id=NULL: グローバルデフォルト料率
-- tenant_id=有: テナント固有設定（グローバルを上書き）
CREATE TABLE "app_fee_configs" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT,
  "payment_type" VARCHAR(30) NOT NULL,
  "fee_rate" DECIMAL(5,4) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_fee_configs_pkey" PRIMARY KEY ("id")
);

-- テナント固有設定のユニーク制約（NULLテナントは複数行を許容するためPARTIAL INDEX使用）
CREATE UNIQUE INDEX "app_fee_configs_tenant_payment_type_key"
  ON "app_fee_configs"("tenant_id", "payment_type")
  WHERE "tenant_id" IS NOT NULL;

-- グローバルデフォルトのユニーク制約
CREATE UNIQUE INDEX "app_fee_configs_default_payment_type_key"
  ON "app_fee_configs"("payment_type")
  WHERE "tenant_id" IS NULL;

CREATE INDEX "app_fee_configs_tenant_id_idx" ON "app_fee_configs"("tenant_id");

DO $$ BEGIN
  ALTER TABLE "app_fee_configs" ADD CONSTRAINT "app_fee_configs_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Application Fee設定変更履歴
CREATE TABLE "app_fee_config_histories" (
  "id" TEXT NOT NULL,
  "config_id" TEXT NOT NULL,
  "tenant_id" TEXT,
  "payment_type" VARCHAR(30) NOT NULL,
  "old_fee_rate" DECIMAL(5,4),
  "new_fee_rate" DECIMAL(5,4) NOT NULL,
  "old_enabled" BOOLEAN,
  "new_enabled" BOOLEAN NOT NULL,
  "changed_by" TEXT NOT NULL,
  "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_fee_config_histories_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "app_fee_config_histories_config_id_idx" ON "app_fee_config_histories"("config_id");
CREATE INDEX "app_fee_config_histories_tenant_id_idx" ON "app_fee_config_histories"("tenant_id");

DO $$ BEGIN
  ALTER TABLE "app_fee_config_histories" ADD CONSTRAINT "app_fee_config_histories_config_id_fkey"
    FOREIGN KEY ("config_id") REFERENCES "app_fee_configs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- グローバルデフォルト料率を挿入（全テナント初期状態OFF）
INSERT INTO "app_fee_configs" ("id", "tenant_id", "payment_type", "fee_rate", "enabled")
VALUES
  (gen_random_uuid()::text, NULL, 'event_advance', 0.0090, false),
  (gen_random_uuid()::text, NULL, 'payment_link', 0.0090, false),
  (gen_random_uuid()::text, NULL, 'subscription', 0.0070, false);

-- 既存テナント向けにテナント固有設定を挿入（全てOFF — 告知後に有効化）
INSERT INTO "app_fee_configs" ("id", "tenant_id", "payment_type", "fee_rate", "enabled")
SELECT
  gen_random_uuid()::text,
  t.id,
  pt.payment_type,
  CASE WHEN pt.payment_type = 'subscription' THEN 0.0070 ELSE 0.0090 END,
  false
FROM "tenants" t
CROSS JOIN (VALUES ('event_advance'), ('payment_link'), ('subscription')) AS pt(payment_type)
WHERE t.deleted_at IS NULL;

-- reservationsにApplication Fee関連カラムを追加
ALTER TABLE "reservations"
  ADD COLUMN IF NOT EXISTS "application_fee_amount" INTEGER,
  ADD COLUMN IF NOT EXISTS "application_fee_rate" DECIMAL(5,4),
  ADD COLUMN IF NOT EXISTS "stripe_fee_amount" INTEGER,
  ADD COLUMN IF NOT EXISTS "stripe_balance_transaction_id" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "stripe_application_fee_id" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "payment_method_type" VARCHAR(30);

-- refundsにApplication Fee返金額カラムを追加
ALTER TABLE "refunds"
  ADD COLUMN IF NOT EXISTS "fee_refund_amount" INTEGER,
  ADD COLUMN IF NOT EXISTS "stripe_fee_refund_id" VARCHAR(100);

-- payment_linksにApplication Fee関連カラムを追加
ALTER TABLE "payment_links"
  ADD COLUMN IF NOT EXISTS "application_fee_amount" INTEGER,
  ADD COLUMN IF NOT EXISTS "application_fee_rate" DECIMAL(5,4);

-- member_subscriptionsにApplication Fee率カラムを追加
ALTER TABLE "member_subscriptions"
  ADD COLUMN IF NOT EXISTS "application_fee_percent" DECIMAL(5,4);

-- tenantsにPayPay有効フラグを追加
ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "paypay_enabled" BOOLEAN NOT NULL DEFAULT false;
