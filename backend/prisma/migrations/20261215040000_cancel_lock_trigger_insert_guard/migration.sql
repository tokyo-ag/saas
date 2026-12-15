-- SUB-CANCEL-18 extension: also apply the cancel lock trigger on INSERT.
-- Prevents inserting a row with both a protected status and a cancel lock set.

DROP TRIGGER IF EXISTS member_subscription_cancel_lock_check ON member_subscriptions;

CREATE TRIGGER member_subscription_cancel_lock_check
BEFORE INSERT OR UPDATE ON member_subscriptions
FOR EACH ROW
EXECUTE FUNCTION enforce_cancel_lock();
