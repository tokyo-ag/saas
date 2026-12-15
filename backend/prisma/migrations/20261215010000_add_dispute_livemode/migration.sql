-- Phase 3-A.5: add livemode to stripe_payment_disputes + update unique constraint
-- livemode を追加してtest/live決済を分離する。
-- 旧制約 (webhook_event_id, stripe_account) は livemode を含まないため差し替える。

-- 旧制約を削除（存在しない場合は無視）
ALTER TABLE stripe_payment_disputes
  DROP CONSTRAINT IF EXISTS stripe_payment_disputes_event_account_key;

-- livemode カラムを追加（既存データは false をデフォルトとする）
ALTER TABLE stripe_payment_disputes
  ADD COLUMN IF NOT EXISTS livemode BOOLEAN NOT NULL DEFAULT FALSE;

-- test/live 分離を含む新しい一意制約
ALTER TABLE stripe_payment_disputes
  ADD CONSTRAINT stripe_payment_disputes_event_account_livemode_key
  UNIQUE (webhook_event_id, stripe_account, livemode);
