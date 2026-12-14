-- SUB-CANCEL-13〜17: 解約ジョブのスキップ理由・管理者再処理フィールドを追加
-- skip_reason: 解約をスキップした理由（old_sub_still_active_in_db, account_mismatch, etc.）
-- admin_note:  管理者による再処理の理由・証跡

ALTER TABLE stripe_subscription_cancel_jobs
  ADD COLUMN IF NOT EXISTS skip_reason TEXT,
  ADD COLUMN IF NOT EXISTS admin_note  TEXT;
