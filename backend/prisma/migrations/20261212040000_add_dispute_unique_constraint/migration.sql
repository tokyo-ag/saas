-- Phase 3-A.2: add unique constraint to stripe_payment_disputes for deduplication
-- Prevents infinite record growth when same event is reprocessed
ALTER TABLE stripe_payment_disputes
  ADD CONSTRAINT stripe_payment_disputes_event_account_key
  UNIQUE (webhook_event_id, stripe_account);
