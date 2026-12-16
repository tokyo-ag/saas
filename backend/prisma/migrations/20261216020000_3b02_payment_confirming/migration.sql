-- Add payment_confirming status for Stripe pre-cancel check
ALTER TYPE "ReservationStatus" ADD VALUE IF NOT EXISTS 'payment_confirming';

-- Columns for cancel-check retry scheduling (3B-02)
ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS cancel_check_retry_at     TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS cancel_check_retry_count  INTEGER NOT NULL DEFAULT 0;