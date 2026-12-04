-- reservationsにpaymentStatusとリトライフィールド追加
ALTER TABLE "reservations"
  ADD COLUMN IF NOT EXISTS "payment_status" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "payment_notify_retry_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_notify_retry_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "payment_notify_failed_at" TIMESTAMP(3);

-- 返金テーブル
CREATE TABLE IF NOT EXISTS "refunds" (
  "id" TEXT NOT NULL,
  "reservation_id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "stripe_refund_id" VARCHAR(100) UNIQUE,
  "amount" INTEGER NOT NULL,
  "reason" TEXT,
  "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "refunded_at" TIMESTAMP(3),
  "admin_account_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "refunds_reservation_id_idx" ON "refunds"("reservation_id");
CREATE INDEX IF NOT EXISTS "refunds_tenant_id_idx" ON "refunds"("tenant_id");
DO $$ BEGIN
  ALTER TABLE "refunds" ADD CONSTRAINT "refunds_reservation_id_fkey"
    FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "refunds" ADD CONSTRAINT "refunds_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
