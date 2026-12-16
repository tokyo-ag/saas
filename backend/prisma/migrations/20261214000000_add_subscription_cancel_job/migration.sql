-- Stripe old-subscription cancel job table.
-- Created inside the Webhook transaction (Transactional Outbox pattern) so the job
-- persists even if the process crashes, and can be recovered and retried.

CREATE TABLE IF NOT EXISTS stripe_subscription_cancel_jobs (
  id               UUID         NOT NULL DEFAULT gen_random_uuid(),
  stripe_account   VARCHAR(100) NOT NULL,
  livemode         BOOLEAN      NOT NULL,
  tenant_id        VARCHAR(100) NOT NULL,
  old_sub_id       VARCHAR(100) NOT NULL,
  new_sub_id       VARCHAR(100) NOT NULL,
  status           VARCHAR(20)  NOT NULL DEFAULT 'pending',
  attempts         INTEGER      NOT NULL DEFAULT 0,
  next_attempt_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_error       TEXT,
  owner_token      VARCHAR(100),
  lease_expires_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  completed_at     TIMESTAMPTZ,

  PRIMARY KEY (id),
  -- Prevent duplicate cancel jobs for the same old subscription.
  CONSTRAINT uq_sub_cancel_old_sub UNIQUE (old_sub_id, stripe_account, livemode)
);

CREATE INDEX IF NOT EXISTS idx_sub_cancel_status_next
  ON stripe_subscription_cancel_jobs (status, next_attempt_at);
