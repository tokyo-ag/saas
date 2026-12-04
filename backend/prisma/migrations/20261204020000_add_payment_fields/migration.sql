-- AddColumns: events - advance pricing by gender + payment notification
ALTER TABLE "events"
  ADD COLUMN IF NOT EXISTS "advance_price_male"       INTEGER,
  ADD COLUMN IF NOT EXISTS "advance_price_female"     INTEGER,
  ADD COLUMN IF NOT EXISTS "advance_discount_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "payment_notify_enabled"   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "payment_notify_template"  TEXT;

-- AddColumns: reservations - payment method & pricing snapshot
ALTER TABLE "reservations"
  ADD COLUMN IF NOT EXISTS "payment_method"        VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "regular_price"         INTEGER,
  ADD COLUMN IF NOT EXISTS "discount_amount"       INTEGER,
  ADD COLUMN IF NOT EXISTS "final_price"           INTEGER,
  ADD COLUMN IF NOT EXISTS "door_collection_amount" INTEGER,
  ADD COLUMN IF NOT EXISTS "payment_notified_at"   TIMESTAMP(3);
