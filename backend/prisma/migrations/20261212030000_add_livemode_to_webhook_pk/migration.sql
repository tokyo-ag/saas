-- Phase 3-A.2: add livemode to stripe_webhook_events PK for test/live separation
-- Drop existing PK and re-create with (id, stripe_account, livemode)
ALTER TABLE stripe_webhook_events DROP CONSTRAINT stripe_webhook_events_pkey;
ALTER TABLE stripe_webhook_events ADD PRIMARY KEY (id, stripe_account, livemode);
