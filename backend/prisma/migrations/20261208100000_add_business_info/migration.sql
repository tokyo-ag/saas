-- CreateTable: business_info（事業者登録情報・特商法ページ用）
CREATE TABLE IF NOT EXISTS "business_info" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "legal_type" VARCHAR(50) NOT NULL,
    "company_name" VARCHAR(200),
    "representative_name" VARCHAR(100) NOT NULL,
    "postal_code" VARCHAR(10) NOT NULL,
    "prefecture" VARCHAR(50) NOT NULL,
    "address1" VARCHAR(200) NOT NULL,
    "address2" VARCHAR(200),
    "phone" VARCHAR(30) NOT NULL,
    "email" VARCHAR(200) NOT NULL,
    "business_category" VARCHAR(100) NOT NULL,
    "service_description" TEXT NOT NULL,
    "website_url" VARCHAR(500),
    "delivery_info" TEXT,
    "return_policy" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_info_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "business_info_tenant_id_key" ON "business_info"("tenant_id");

ALTER TABLE "business_info"
    ADD CONSTRAINT "business_info_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
