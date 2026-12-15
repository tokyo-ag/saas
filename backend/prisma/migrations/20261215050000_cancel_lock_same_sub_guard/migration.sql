-- SUB-CANCEL-18: Block reactivation of the same stripe_subscription_id
-- while a cancel job lock is held, even when the lock is atomically cleared
-- in the same UPDATE statement.
-- Allow: different stripe_subscription_id (checkout.session.completed use case).

CREATE OR REPLACE FUNCTION enforce_cancel_lock()
RETURNS TRIGGER AS $$
BEGIN
  -- Check 1: block protected status while lock is still held
  IF NEW.status IN ('active', 'past_due', 'incomplete')
     AND NEW.pending_cancel_job_id IS NOT NULL THEN
    RAISE EXCEPTION
      'member_subscription % cannot be set to protected status (%) while cancel lock is held (pending_cancel_job_id=%)',
      NEW.id, NEW.status, NEW.pending_cancel_job_id
      USING ERRCODE = 'P0001';
  END IF;

  -- Check 2 (UPDATE only): block same subscription_id reactivation while cancel job was active
  -- Prevents: UPDATE SET status=active, pending_cancel_job_id=NULL (atomic lock clear, same sub)
  -- Allows:   UPDATE SET status=active, pending_cancel_job_id=NULL, stripe_subscription_id=NEW_ID
  IF TG_OP = 'UPDATE'
     AND NEW.status IN ('active', 'past_due', 'incomplete')
     AND OLD.pending_cancel_job_id IS NOT NULL
     AND NEW.pending_cancel_job_id IS NULL
     AND OLD.stripe_subscription_id IS NOT DISTINCT FROM NEW.stripe_subscription_id
     AND NEW.stripe_subscription_id IS NOT NULL THEN
    RAISE EXCEPTION
      'member_subscription % cannot reactivate same subscription (%) while cancel job was active (job=%)',
      NEW.id, NEW.stripe_subscription_id, OLD.pending_cancel_job_id
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
