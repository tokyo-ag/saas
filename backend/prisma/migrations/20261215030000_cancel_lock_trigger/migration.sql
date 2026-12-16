-- SUB-CANCEL-18: DB-level cancel lock enforcement.
-- Prevents any DB connection (ORM, raw SQL, admin tools) from setting a protected
-- status (active/past_due/incomplete) while pending_cancel_job_id is set.
-- Clearing the lock in the same UPDATE (SET status=active, pending_cancel_job_id=NULL)
-- is allowed so an admin can manually reactivate after resolving the cancel job.

CREATE OR REPLACE FUNCTION enforce_cancel_lock()
RETURNS TRIGGER AS $$
BEGIN
  -- Block transition to protected status while cancel lock is still held.
  -- Setting pending_cancel_job_id = NULL in the same UPDATE is OK.
  IF NEW.status IN ('active', 'past_due', 'incomplete')
     AND NEW.pending_cancel_job_id IS NOT NULL THEN
    RAISE EXCEPTION
      'member_subscription % cannot be set to protected status (%) while cancel job lock is held (pending_cancel_job_id=%)',
      NEW.id, NEW.status, NEW.pending_cancel_job_id
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER member_subscription_cancel_lock_check
BEFORE UPDATE ON member_subscriptions
FOR EACH ROW
EXECUTE FUNCTION enforce_cancel_lock();
