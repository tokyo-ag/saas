-- Stripe Webhook冪等性テーブル
-- Stripe Event IDの重複受信・二重処理を防止する
-- 同時配送の競合防止にUNIQUEインデックスとSELECT FOR UPDATEを使用する

CREATE TABLE stripe_webhook_events (
  id              VARCHAR(100) NOT NULL,
  stripe_account  VARCHAR(100) NOT NULL,
  livemode        BOOLEAN      NOT NULL,
  status          VARCHAR(20)  NOT NULL DEFAULT 'processing',
  event_type      VARCHAR(100),
  processed_at    TIMESTAMPTZ,
  error_message   TEXT,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  -- (id, stripe_account) の複合UNIQUE: 同一イベントがBillingとConnect両経路で
  -- 届いても別レコードとして扱う。stripe_accountは常に一定の値が入る:
  --   Billing Webhook   → 'platform'
  --   Connect Webhook   → Connected Account ID (acct_...)
  --   Direct Webhook    → 'tenant:{tenantId}'
  CONSTRAINT stripe_webhook_events_pkey PRIMARY KEY (id, stripe_account)
);

-- 未処理イベントの再取得用インデックス
CREATE INDEX stripe_webhook_events_status_idx ON stripe_webhook_events (status)
  WHERE status IN ('processing', 'failed');
