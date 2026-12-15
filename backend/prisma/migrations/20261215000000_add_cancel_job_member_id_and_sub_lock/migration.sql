-- SUB-CANCEL-15/18/19: 解約ジョブへの member_id 追加 + member_subscriptions への解約ロック
ALTER TABLE stripe_subscription_cancel_jobs
  ADD COLUMN IF NOT EXISTS member_id TEXT;

-- SUB-CANCEL-18 TOCTOU対策: 解約ジョブ実行中は再有効化を阻止するロックカラム
-- NULL = 解約ジョブなし, 非NULL = 解約処理中 (値はジョブID)
ALTER TABLE member_subscriptions
  ADD COLUMN IF NOT EXISTS pending_cancel_job_id TEXT;

CREATE INDEX IF NOT EXISTS idx_member_subs_cancel_job
  ON member_subscriptions(pending_cancel_job_id)
  WHERE pending_cancel_job_id IS NOT NULL;
