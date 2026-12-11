-- Stripe決済照合失敗記録テーブル
-- Webhookで決済情報の照合に失敗した際、調査・再照合のための記録を残す。
-- Stripeで課金が成立している可能性があるため、無視・破棄せず記録する。
-- 自動返金・自動修正は行わない（管理者が調査して判断する）。

CREATE TABLE stripe_payment_disputes (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_event_id  VARCHAR(100) NOT NULL,
  stripe_account    VARCHAR(100) NOT NULL,
  reservation_id    UUID,
  expected_amount   INTEGER,
  actual_amount     INTEGER,
  currency          VARCHAR(10),
  stripe_session_id VARCHAR(100),
  tenant_id         VARCHAR(100),
  mismatch_reason   VARCHAR(100) NOT NULL,
  raw_session       JSONB,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX stripe_payment_disputes_reservation_idx
  ON stripe_payment_disputes (reservation_id)
  WHERE reservation_id IS NOT NULL;

CREATE INDEX stripe_payment_disputes_created_idx
  ON stripe_payment_disputes (created_at DESC);
