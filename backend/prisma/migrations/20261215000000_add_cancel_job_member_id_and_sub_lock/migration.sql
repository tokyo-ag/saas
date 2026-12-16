-- SUB-CANCEL-15/18/19: add member_id to cancel jobs + cancel lock column on member_subscriptions.

ALTER TABLE stripe_subscription_cancel_jobs
  ADD COLUMN IF NOT EXISTS member_id TEXT;

-- SUB-CANCEL-18 TOCTOU guard: lock column that blocks reactivation while a cancel job runs.
-- NULL = no active cancel job; non-NULL = cancel in progress (value is the job id).
ALTER TABLE member_subscriptions
  ADD COLUMN IF NOT EXISTS pending_cancel_job_id TEXT;

CREATE INDEX IF NOT EXISTS idx_member_subs_cancel_job
  ON member_subscriptions(pending_cancel_job_id)
  WHERE pending_cancel_job_id IS NOT NULL;
