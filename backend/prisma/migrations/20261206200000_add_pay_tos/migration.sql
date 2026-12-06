-- CreateEnum
CREATE TYPE "PayTosStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable: COMIU PAY利用規約バージョン管理
CREATE TABLE "pay_tos_versions" (
    "id"           TEXT NOT NULL,
    "version"      VARCHAR(20) NOT NULL,
    "title"        VARCHAR(200) NOT NULL,
    "content"      TEXT NOT NULL,
    "content_hash" VARCHAR(64) NOT NULL,
    "status"       "PayTosStatus" NOT NULL DEFAULT 'DRAFT',
    "is_current"   BOOLEAN NOT NULL DEFAULT false,
    "requires_re"  BOOLEAN NOT NULL DEFAULT false,
    "effective_at" TIMESTAMP(3),
    "change_note"  VARCHAR(500),
    "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"   TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pay_tos_versions_pkey" PRIMARY KEY ("id")
);

-- UniqueIndex: バージョン番号一意
CREATE UNIQUE INDEX "pay_tos_versions_version_key" ON "pay_tos_versions"("version");

-- PartialUniqueIndex: 現行規約は同時に1件のみ（is_current=true が複数存在しない）
CREATE UNIQUE INDEX "pay_tos_versions_current_unique"
  ON "pay_tos_versions"("is_current")
  WHERE "is_current" = true;

-- CreateTable: 同意履歴（tenantId/adminAccountIdはFKなし・削除後も保存）
CREATE TABLE "pay_tos_consents" (
    "id"               TEXT NOT NULL,
    "tenant_id"        VARCHAR(100) NOT NULL,
    "admin_account_id" VARCHAR(100) NOT NULL,
    "admin_email"      VARCHAR(200) NOT NULL,
    "tos_version_id"   TEXT NOT NULL,
    "agreed_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consent_terms"    BOOLEAN NOT NULL,
    "consent_external" BOOLEAN NOT NULL,
    "consent_risk"     BOOLEAN NOT NULL,
    "consent_fee"      BOOLEAN NOT NULL,

    CONSTRAINT "pay_tos_consents_pkey" PRIMARY KEY ("id")
);

-- UniqueIndex: 同一テナント×同一バージョンの重複防止（冪等）
CREATE UNIQUE INDEX "pay_tos_consents_tenant_version_unique"
  ON "pay_tos_consents"("tenant_id", "tos_version_id");

-- Index
CREATE INDEX "pay_tos_consents_tenant_id_idx" ON "pay_tos_consents"("tenant_id");
CREATE INDEX "pay_tos_consents_admin_account_id_idx" ON "pay_tos_consents"("admin_account_id");

-- FK: tosVersionId → pay_tos_versions.id
ALTER TABLE "pay_tos_consents"
  ADD CONSTRAINT "pay_tos_consents_tos_version_id_fkey"
  FOREIGN KEY ("tos_version_id")
  REFERENCES "pay_tos_versions"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
