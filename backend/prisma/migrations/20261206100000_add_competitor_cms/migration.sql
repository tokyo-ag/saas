-- AddTable: competitors
CREATE TABLE "competitors" (
  "id"              UUID         NOT NULL DEFAULT gen_random_uuid(),
  "slug"            VARCHAR(80)  NOT NULL,
  "name"            VARCHAR(100) NOT NULL,
  "official_url"    VARCHAR(500),
  "logo_url"        TEXT,
  "tagline"         VARCHAR(200),
  "summary"         TEXT,
  "target_audience" VARCHAR(200),
  "sort_order"      INTEGER      NOT NULL DEFAULT 0,
  "status"          VARCHAR(20)  NOT NULL DEFAULT 'draft',
  "surveyed_at"     TIMESTAMP(3),
  "created_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "competitors_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "competitors_slug_key" ON "competitors"("slug");

-- AddTable: competitor_plans
CREATE TABLE "competitor_plans" (
  "id"               UUID         NOT NULL DEFAULT gen_random_uuid(),
  "competitor_id"    UUID         NOT NULL,
  "plan_name"        VARCHAR(100) NOT NULL,
  "plan_type"        VARCHAR(20)  NOT NULL DEFAULT 'paid',
  "initial_fee_jpy"  INTEGER,
  "monthly_fee_jpy"  INTEGER,
  "contract_period"  VARCHAR(100),
  "tax_included"     BOOLEAN      NOT NULL DEFAULT true,
  "notes"            TEXT,
  "source_url"       VARCHAR(500),
  "confirmed_at"     TIMESTAMP(3),
  "sort_order"       INTEGER      NOT NULL DEFAULT 0,
  CONSTRAINT "competitor_plans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "competitor_plans_competitor_id_idx" ON "competitor_plans"("competitor_id");
ALTER TABLE "competitor_plans"
  ADD CONSTRAINT "competitor_plans_competitor_id_fkey"
  FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddTable: competitor_payment_fees
CREATE TABLE "competitor_payment_fees" (
  "id"                    UUID         NOT NULL DEFAULT gen_random_uuid(),
  "plan_id"               UUID         NOT NULL,
  "payment_type"          VARCHAR(40)  NOT NULL,
  "payment_method"        VARCHAR(40),
  "fee_rate"              DECIMAL(6,4),
  "fixed_fee_jpy"         INTEGER,
  "withdrawal_fee_jpy"    INTEGER,
  "min_fee_jpy"           INTEGER,
  "fee_paid_by"           VARCHAR(20),
  "applicable_condition"  VARCHAR(300),
  "tax_included"          BOOLEAN      NOT NULL DEFAULT true,
  "source_url"            VARCHAR(500),
  "confirmed_at"          TIMESTAMP(3),
  "notes"                 TEXT,
  "sort_order"            INTEGER      NOT NULL DEFAULT 0,
  CONSTRAINT "competitor_payment_fees_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "competitor_payment_fees_plan_id_idx" ON "competitor_payment_fees"("plan_id");
ALTER TABLE "competitor_payment_fees"
  ADD CONSTRAINT "competitor_payment_fees_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "competitor_plans"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddTable: competitor_feature_categories
CREATE TABLE "competitor_feature_categories" (
  "id"         UUID         NOT NULL DEFAULT gen_random_uuid(),
  "slug"       VARCHAR(60)  NOT NULL,
  "label"      VARCHAR(100) NOT NULL,
  "sort_order" INTEGER      NOT NULL DEFAULT 0,
  CONSTRAINT "competitor_feature_categories_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "competitor_feature_categories_slug_key"
  ON "competitor_feature_categories"("slug");

-- AddTable: competitor_feature_definitions
CREATE TABLE "competitor_feature_definitions" (
  "id"          UUID         NOT NULL DEFAULT gen_random_uuid(),
  "category_id" UUID         NOT NULL,
  "key"         VARCHAR(60)  NOT NULL,
  "label"       VARCHAR(100) NOT NULL,
  "description" VARCHAR(300),
  "sort_order"  INTEGER      NOT NULL DEFAULT 0,
  CONSTRAINT "competitor_feature_definitions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "competitor_feature_definitions_key_key"
  ON "competitor_feature_definitions"("key");
CREATE INDEX "competitor_feature_definitions_category_id_idx"
  ON "competitor_feature_definitions"("category_id");
ALTER TABLE "competitor_feature_definitions"
  ADD CONSTRAINT "competitor_feature_definitions_category_id_fkey"
  FOREIGN KEY ("category_id") REFERENCES "competitor_feature_categories"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddTable: competitor_features
CREATE TABLE "competitor_features" (
  "id"            UUID        NOT NULL DEFAULT gen_random_uuid(),
  "competitor_id" UUID        NOT NULL,
  "plan_id"       UUID,
  "feature_key"   VARCHAR(60) NOT NULL,
  "status"        VARCHAR(20) NOT NULL DEFAULT 'unconfirmed',
  "note"          VARCHAR(300),
  "source_url"    VARCHAR(500),
  "confirmed_at"  TIMESTAMP(3),
  CONSTRAINT "competitor_features_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "competitor_features_competitor_id_idx" ON "competitor_features"("competitor_id");
CREATE INDEX "competitor_features_plan_id_idx" ON "competitor_features"("plan_id");
CREATE UNIQUE INDEX "competitor_features_comp_null_plan_key_unique"
  ON "competitor_features"("competitor_id", "feature_key")
  WHERE "plan_id" IS NULL;
CREATE UNIQUE INDEX "competitor_features_comp_plan_key_unique"
  ON "competitor_features"("competitor_id", "plan_id", "feature_key")
  WHERE "plan_id" IS NOT NULL;
ALTER TABLE "competitor_features"
  ADD CONSTRAINT "competitor_features_competitor_id_fkey"
  FOREIGN KEY ("competitor_id") REFERENCES "competitors"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "competitor_features"
  ADD CONSTRAINT "competitor_features_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "competitor_plans"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "competitor_features"
  ADD CONSTRAINT "competitor_features_feature_key_fkey"
  FOREIGN KEY ("feature_key") REFERENCES "competitor_feature_definitions"("key")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed: initial feature categories
INSERT INTO "competitor_feature_categories" ("id", "slug", "label", "sort_order") VALUES
  (gen_random_uuid(), 'site',       'サイト構築', 10),
  (gen_random_uuid(), 'marketing',  '集客',       20),
  (gen_random_uuid(), 'line',       'LINE',        30),
  (gen_random_uuid(), 'operations', '運営',        40),
  (gen_random_uuid(), 'payment',    '決済',        50);

-- Seed: initial feature definitions
INSERT INTO "competitor_feature_definitions" ("id", "category_id", "key", "label", "sort_order")
SELECT gen_random_uuid(), c.id, d.key, d.label, d.sort_order
FROM "competitor_feature_categories" c
JOIN (VALUES
  ('site',       'homepage',              '団体専用ホームページ',  10),
  ('site',       'cms_blog',              'CMS/ブログ',            20),
  ('site',       'review',                '口コミ',                30),
  ('site',       'custom_domain',         '独自ドメイン',          40),
  ('marketing',  'seo',                   'SEO関連機能',           10),
  ('marketing',  'aeo',                   'AEO関連機能',           20),
  ('marketing',  'portal',                'ポータルサイト掲載',    30),
  ('marketing',  'cross_send',            '団体横断の送客',        40),
  ('line',       'line_integration',      'LINE API連携',          10),
  ('line',       'liff',                  'LIFF',                  20),
  ('line',       'flex_message',          'Flex Message',          30),
  ('line',       'auto_reminder',         '自動リマインド',        40),
  ('line',       'step_delivery',         'ステップ配信',          50),
  ('line',       'segment_delivery',      'セグメント配信',        60),
  ('line',       'customer_analytics',    '顧客分析',              70),
  ('operations', 'event_management',      'イベント管理',          10),
  ('operations', 'reservation_management','予約管理',              20),
  ('operations', 'member_management',     '会員管理',              30),
  ('operations', 'collab_event',          'コラボイベント',        40),
  ('operations', 'gender_pricing',        '男女別料金設定',        50),
  ('operations', 'member_discount',       '会員参加費割引',        60),
  ('operations', 'multi_organizer',       '複数管理者',            70),
  ('operations', 'qr_checkin',            'QRチェックイン',        80),
  ('operations', 'calendar_sync',         'カレンダー連携',        90),
  ('payment',    'payment_online',        'イベント事前決済',      10),
  ('payment',    'payment_link',          '手動決済リンク',        20),
  ('payment',    'payment_paypay',        'PayPay',                30),
  ('payment',    'subscription',          'サブスク・月謝',        40),
  ('payment',    'refund_management',     '返金管理',              50),
  ('payment',    'sales_management',      '売上管理',              60)
) AS d(cat_slug, key, label, sort_order) ON c.slug = d.cat_slug;
