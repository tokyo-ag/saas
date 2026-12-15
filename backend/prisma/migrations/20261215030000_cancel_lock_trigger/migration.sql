-- SUB-CANCEL-18 根本修正: DBレベルでの解約ロック強制
--
-- 解約ジョブが pending_cancel_job_id をセットした行に対して、
-- どのDB接続（ORM経由、raw SQL、管理ツール等）からも
-- 保護対象ステータス（active/past_due/incomplete）への更新を禁止するトリガー。
--
-- 解除方法: pending_cancel_job_id = NULL に同時にリセットする UPDATE は許可される。
-- 例: UPDATE member_subscriptions
--       SET status = 'active', pending_cancel_job_id = NULL
--       WHERE ...
-- これにより、管理者による手動ロック解除後の再有効化は可能。

CREATE OR REPLACE FUNCTION enforce_cancel_lock()
RETURNS TRIGGER AS $$
BEGIN
  -- pending_cancel_job_id が残ったまま保護対象ステータスへの遷移を禁止
  -- NEW.pending_cancel_job_id IS NULL の場合（ロックを同時に解除）はOK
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
