-- SUB-CANCEL-18 強化: 同一Subscription IDの再有効化をブロック
--
-- 問題: 以下のUPDATEはトリガーを通過してしまう:
--   UPDATE member_subscriptions
--     SET status = 'active', pending_cancel_job_id = NULL
--     WHERE stripe_subscription_id = 'sub_OLD' AND ...
--   → NEW.pending_cancel_job_id = NULL のため既存チェックを通過
--   → しかし解約処理中の同一サブスクリプションを再有効化してしまう
--
-- 修正: UPDATEの場合、以下を同時に追加でブロックする:
--   - OLD.pending_cancel_job_id IS NOT NULL (ロックが保持されていた)
--   - NEW.stripe_subscription_id = OLD.stripe_subscription_id (同一サブID)
--   - NEW.pending_cancel_job_id IS NULL (ロックを同時に解除しようとしている)
--   - NEW.status IN protected
-- 例外: NEW.stripe_subscription_id が変わった場合はOK
--   （checkout.session.completedで新サブへ切り替え）

CREATE OR REPLACE FUNCTION enforce_cancel_lock()
RETURNS TRIGGER AS $$
BEGIN
  -- Check 1: ロックを保持したまま保護対象ステータスへ遷移を禁止
  IF NEW.status IN ('active', 'past_due', 'incomplete')
     AND NEW.pending_cancel_job_id IS NOT NULL THEN
    RAISE EXCEPTION
      'member_subscription % cannot be set to protected status (%) while cancel lock is held (pending_cancel_job_id=%)',
      NEW.id, NEW.status, NEW.pending_cancel_job_id
      USING ERRCODE = 'P0001';
  END IF;

  -- Check 2 (UPDATEのみ): 同一Subscription IDの再有効化をブロック
  -- ロックを原子的に解除しながら同一サブを再有効化しようとするケースを防ぐ。
  -- 新しいSubscription IDへの切り替え（checkout.session.completed）はOK。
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
