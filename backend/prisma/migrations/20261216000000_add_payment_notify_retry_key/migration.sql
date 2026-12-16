-- Phase 3-A.6 fix: X-Line-Retry-Key persistence for idempotent LINE notifications
-- A UUID generated before the LINE API call, persisted so the same key can be
-- reused on retry (scheduler recovery). LINE deduplicates messages with the same
-- retry key received within 24 hours, preventing duplicate payment notifications
-- when LINE returns a transient error after actually delivering the message.
ALTER TABLE reservations
  ADD COLUMN IF NOT EXISTS payment_notify_retry_key VARCHAR(36);
