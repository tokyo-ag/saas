-- フェーズ3-A.2: Webhook処理権リース機構の追加
-- owner_token: 処理権を持つプロセスの識別子（UUID）
-- lease_expires_at: リース有効期限（NULLのときは旧形式のレコード）

ALTER TABLE stripe_webhook_events
  ADD COLUMN IF NOT EXISTS owner_token TEXT,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;

-- 旧実装で残存した processing レコードを failed に移行する
-- （lease_expires_at が NULL = owner_token なし = 旧形式 = 復旧不可能な状態）
-- Stripe再送時に再取得できるよう failed にして安全に復旧させる
UPDATE stripe_webhook_events
  SET status        = 'failed',
      error_message = 'migrated: legacy processing record without owner token'
  WHERE status = 'processing'
    AND owner_token IS NULL;

-- active中のイベント検索用インデックス
CREATE INDEX IF NOT EXISTS stripe_webhook_events_active_idx
  ON stripe_webhook_events (status, lease_expires_at)
  WHERE status = 'processing';
