-- Phase 3-A.5: add livemode to stripe_payment_disputes and update unique constraint
-- to separate test and live payment records.

-- Drop old 2-column constraint (does not exist on a fresh deployment).
ALTER TABLE stripe_payment_disputes
  DROP CONSTRAINT IF EXISTS stripe_payment_disputes_event_account_key;

-- Add livemode column (default false for existing rows).
ALTER TABLE stripe_payment_disputes
  ADD COLUMN IF NOT EXISTS livemode BOOLEAN NOT NULL DEFAULT FALSE;

-- New 3-column unique constraint including livemode.
ALTER TABLE stripe_payment_disputes
  ADD CONSTRAINT stripe_payment_disputes_event_account_livemode_key
  UNIQUE (webhook_event_id, stripe_account, livemode);
