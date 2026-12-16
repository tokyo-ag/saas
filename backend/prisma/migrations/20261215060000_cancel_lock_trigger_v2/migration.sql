-- Trigger v2: redesign enforce_cancel_lock() to fix initial lock acquisition.
--
-- v1 Check 1 fired on UPDATE even when OLD.pending_cancel_job_id was NULL,
-- blocking legitimate initial lock acquisition (webhook handler setting job id
-- on an active subscription). Fixed: Check 1 (UPDATE path) now only fires when
-- the lock was ALREADY held before this update (OLD.pending_cancel_job_id IS NOT NULL).
--
-- Decision table for UPDATE:
--   initial lock set  (OLD.lock=NULL, NEW.lock=jobId, status stays protected) -> ALLOW
--   status=protected, lock stays held (OLD=X, NEW=X)                          -> BLOCK
--   same sub + atomic lock clear + protected (T2)                             -> BLOCK
--   new sub + lock stays held + protected (T3)                                -> BLOCK
--   new sub + atomic lock clear + protected (T4, checkout.session)            -> ALLOW
--
-- INSERT check is unchanged: block inserting a row with protected status AND lock.

CREATE OR REPLACE FUNCTION enforce_cancel_lock()
RETURNS TRIGGER AS $$
BEGIN
  -- INSERT check: block inserting with protected status and cancel lock set
  IF TG_OP = 'INSERT'
     AND NEW.status IN ('active', 'past_due', 'incomplete')
     AND NEW.pending_cancel_job_id IS NOT NULL THEN
    RAISE EXCEPTION
      'member_subscription % cannot be inserted with protected status (%) while cancel lock is held (pending_cancel_job_id=%)',
      NEW.id, NEW.status, NEW.pending_cancel_job_id
      USING ERRCODE = 'P0001';
  END IF;

  -- UPDATE check: block protected status when lock was already held before this update,
  -- EXCEPT when a different stripe_subscription_id is being atomically activated
  -- with the lock cleared (checkout.session.completed use case).
  IF TG_OP = 'UPDATE'
     AND NEW.status IN ('active', 'past_due', 'incomplete')
     AND OLD.pending_cancel_job_id IS NOT NULL
     AND NOT (
       NEW.pending_cancel_job_id IS NULL
       AND NEW.stripe_subscription_id IS NOT NULL
       AND OLD.stripe_subscription_id IS DISTINCT FROM NEW.stripe_subscription_id
     ) THEN
    -- Distinguish same-sub reactivation (Check 2) from general lock violation (Check 1)
    -- for a more specific error message.
    IF NEW.pending_cancel_job_id IS NULL
       AND OLD.stripe_subscription_id IS NOT DISTINCT FROM NEW.stripe_subscription_id
       AND NEW.stripe_subscription_id IS NOT NULL THEN
      RAISE EXCEPTION
        'member_subscription % cannot reactivate same subscription (%) while cancel job was active (job=%)',
        NEW.id, NEW.stripe_subscription_id, OLD.pending_cancel_job_id
        USING ERRCODE = 'P0001';
    ELSE
      RAISE EXCEPTION
        'member_subscription % cannot be set to protected status (%) while cancel lock is held (pending_cancel_job_id=%)',
        NEW.id, NEW.status, OLD.pending_cancel_job_id
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
