-- SUB-CANCEL-13-17: add skip_reason and admin_note fields to cancel job table.
-- skip_reason: reason the cancel was skipped (old_sub_still_active_in_db, account_mismatch, etc.)
-- admin_note:  reason and evidence for manual admin reprocessing.

ALTER TABLE stripe_subscription_cancel_jobs
  ADD COLUMN IF NOT EXISTS skip_reason TEXT,
  ADD COLUMN IF NOT EXISTS admin_note  TEXT;
