-- テナントにサブスクリプション通知・口コミ回収設定を追加
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS subscription_notify_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS subscription_notify_template TEXT,
  ADD COLUMN IF NOT EXISTS subscription_notify_flex_contents JSONB,
  ADD COLUMN IF NOT EXISTS subscription_notify_button_text VARCHAR(100),
  ADD COLUMN IF NOT EXISTS subscription_notify_button_url VARCHAR(500),
  ADD COLUMN IF NOT EXISTS review_collect_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_collect_timing VARCHAR(20) NOT NULL DEFAULT 'next_19',
  ADD COLUMN IF NOT EXISTS review_collect_template TEXT,
  ADD COLUMN IF NOT EXISTS review_collect_button_text VARCHAR(100);

-- イベントに口コミ回収設定（テナントデフォルト上書き用）を追加
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS review_collect_event_enabled BOOLEAN,
  ADD COLUMN IF NOT EXISTS review_collect_event_timing VARCHAR(20),
  ADD COLUMN IF NOT EXISTS review_collect_delay_min INTEGER;

-- サブスク加入通知管理
ALTER TABLE member_subscriptions
  ADD COLUMN IF NOT EXISTS join_notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS join_notify_retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS join_notify_failed_at TIMESTAMPTZ;

-- 参加者単位の通知履歴テーブル（口コミ回収等）
CREATE TABLE IF NOT EXISTS line_notification_logs (
  id              VARCHAR(30) PRIMARY KEY,
  tenant_id       VARCHAR(36) NOT NULL,
  line_user_id    VARCHAR(100) NOT NULL,
  type            VARCHAR(50) NOT NULL,
  reference_id    VARCHAR(100),
  event_id        VARCHAR(100),
  status          VARCHAR(20) NOT NULL DEFAULT 'pending',
  error_reason    TEXT,
  retry_count     INTEGER NOT NULL DEFAULT 0,
  scheduled_at    TIMESTAMPTZ NOT NULL,
  sent_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_line_notification_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id),
  CONSTRAINT unique_line_notification UNIQUE (tenant_id, type, reference_id)
);

CREATE INDEX IF NOT EXISTS idx_line_notification_logs_schedule
  ON line_notification_logs (status, scheduled_at);
