-- Prevent DB-level duplicate active subscriptions for same tenant+member+plan (E-03)
CREATE UNIQUE INDEX IF NOT EXISTS uq_member_sub_active
  ON member_subscriptions (tenant_id, member_id, plan_id)
  WHERE status IN ('active', 'past_due', 'incomplete');