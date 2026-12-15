-- Phase 3-A.7: Migration safety audit
--
-- Safety analysis of the migration chain:
--
-- 20261212000000: CREATE TABLE stripe_webhook_events - safe (new table)
-- 20261212010000: CREATE TABLE stripe_payment_disputes - safe (new table)
-- 20261212020000: ADD COLUMN IF NOT EXISTS owner_token, lease_expires_at - idempotent
--                 UPDATE ... SET status='failed' WHERE ... - safe (no-op if no rows match)
-- 20261212030000: DROP CONSTRAINT + ADD PRIMARY KEY - requires livemode column already exists
--                 (livemode was in CREATE TABLE so this is safe)
-- 20261212040000: ADD CONSTRAINT UNIQUE(webhook_event_id, stripe_account) on new table
--                 Risk: fails if duplicate rows exist
-- 20261215010000: DROP CONSTRAINT IF EXISTS + ADD COLUMN IF NOT EXISTS livemode
--                 + ADD CONSTRAINT with livemode - guards previous failure
--
-- Safety fix for 20261212040000 risk:
-- Deduplicate stripe_payment_disputes before any UNIQUE constraint is applied.
-- On a fresh deployment this is a no-op. On an incrementally-deployed DB where
-- 20261212040000 was attempted and failed, this removes duplicates so the
-- constraint in 20261215010000 can be applied.

DELETE FROM stripe_payment_disputes a
USING stripe_payment_disputes b
WHERE a.id <> b.id
  AND a.webhook_event_id = b.webhook_event_id
  AND a.stripe_account   = b.stripe_account
  AND COALESCE(a.livemode, FALSE) = COALESCE(b.livemode, FALSE)
  AND a.created_at > b.created_at;

-- Ensure livemode column exists (idempotent - 20261215010000 may have already added it)
ALTER TABLE stripe_payment_disputes
  ADD COLUMN IF NOT EXISTS livemode BOOLEAN NOT NULL DEFAULT FALSE;

-- Drop old 2-column constraint if present (idempotent - IF EXISTS)
ALTER TABLE stripe_payment_disputes
  DROP CONSTRAINT IF EXISTS stripe_payment_disputes_event_account_key;

-- Ensure the 3-column constraint exists (idempotent via IF NOT EXISTS equivalent)
-- PostgreSQL does not support ADD CONSTRAINT IF NOT EXISTS directly;
-- use a DO block to guard against duplicate constraint errors.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'stripe_payment_disputes_event_account_livemode_key'
      AND conrelid = 'stripe_payment_disputes'::regclass
  ) THEN
    ALTER TABLE stripe_payment_disputes
      ADD CONSTRAINT stripe_payment_disputes_event_account_livemode_key
      UNIQUE (webhook_event_id, stripe_account, livemode);
  END IF;
END;
$$;
