-- Track when payment_notify_retry_key was first generated (A6-04 24h limit)
ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS payment_notify_retry_key_created_at TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS payment_notify_needs_check           BOOLEAN NOT NULL DEFAULT FALSE;