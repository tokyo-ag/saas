-- Trigger v2: Redesign enforce_cancel_lock() to fix two issues:
--
-- Bug in v1 Check 1: fired on UPDATE even when pending_cancel_job_id was NULL before,
-- blocking legitimate initial lock acquisition (webhook handler setting job id on active sub).
-- Now Check 1 only fires when the lock was ALREADY held (OLD.pending_cancel_job_id IS NOT NULL).
--
-- v1 Check 2 (same sub-id reactivation) is now a subset of revised Check 1, but kept
-- separately for a precise error message.
--
-- Cases and expected outcomes:
--   INSERT active + lock → BLOCKED (unchanged)
--   UPDATE: initial lock set (OLD.lock=NULL, NEW.lock=jobId, status stays active) → ALLOW
--   UPDATE: status=active, lock stays held (OLD.lock=X, NEW.lock=X) → BLOCKED
--   UPDATE: same sub + atomic lock clear + active (T2) → BLOCKED
--   UPDATE: new sub + lock stays held + active (T3) → BLOCKED
--   UPDATE: new sub + atomic lock clear + active (T4, checkout.session) → ALLOW

CREATE OR REPLACE FUNCTION enforce_cancel_lock()
RETURNS TRIGGER AS $$
BEGIN
  -- INSERT check: block inserting a row with protected status AND cancel lock
  IF TG_OP = 'INSERT'
     AND NEW.status IN ('active', 'past_due', 'incomplete')
     AND NEW.pending_cancel_job_id IS NOT NULL THEN
    RAISE EXCEPTION
      'member_subscription % cannot be inserted with protected status (%) while cancel lock is held (pending_cancel_job_id=%)',
      NEW.id, NEW.status, NEW.pending_cancel_job_id
      USING ERRCODE = 'P0001';
  END IF;

  -- UPDATE check: block any protected-status update when lock was already held BEFORE this update,
  -- EXCEPT the specific case of a different-sub-id being atomically activated with lock cleared
  -- (checkout.session.completed use case).
  IF TG_OP = 'UPDATE'
     AND NEW.status IN ('active', 'past_due', 'incomplete')
     AND OLD.pending_cancel_job_id IS NOT NULL
     AND NOT (
       NEW.pending_cancel_job_id IS NULL
       AND NEW.stripe_subscription_id IS NOT NULL
       AND OLD.stripe_subscription_id IS DISTINCT FROM NEW.stripe_subscription_id
     ) THEN
    -- Distinguish same-sub reactivation (Check 2) from general lock violation (Check 1)
    -- for a clearer error message.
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
