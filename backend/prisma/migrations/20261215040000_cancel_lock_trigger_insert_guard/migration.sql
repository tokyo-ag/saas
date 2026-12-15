-- SUB-CANCEL-18 拡張: INSERTにもトリガーを適用する
-- UPDATEだけでなくINSERTでもprotected statusとcancel lockの同時設定を防ぐ

DROP TRIGGER IF EXISTS member_subscription_cancel_lock_check ON member_subscriptions;

CREATE TRIGGER member_subscription_cancel_lock_check
BEFORE INSERT OR UPDATE ON member_subscriptions
FOR EACH ROW
EXECUTE FUNCTION enforce_cancel_lock();
