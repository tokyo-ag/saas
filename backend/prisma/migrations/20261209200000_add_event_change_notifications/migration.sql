-- イベント変更通知の配信履歴テーブル
-- 既存のeventやreservationには一切書き込まない独立した追記専用テーブル
CREATE TABLE event_change_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id VARCHAR(100) NOT NULL,
  event_id VARCHAR(100) NOT NULL,
  event_title TEXT NOT NULL,
  notification_title TEXT NOT NULL,
  reason TEXT,
  new_location TEXT,
  new_time TEXT,
  new_content TEXT,
  free_message TEXT,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  is_test BOOLEAN NOT NULL DEFAULT false,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ecn_tenant_event ON event_change_notifications(tenant_id, event_id);
CREATE INDEX idx_ecn_sent_at ON event_change_notifications(sent_at DESC);
