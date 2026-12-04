-- CreateTable: subscription_plans
CREATE TABLE "subscription_plans" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "description" TEXT,
  "monthly_price" INTEGER NOT NULL,
  "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "member_event_price_male" INTEGER,
  "member_event_price_female" INTEGER,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "stripe_product_id" VARCHAR(100),
  "stripe_price_id" VARCHAR(100),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "subscription_plans_tenant_id_active_idx" ON "subscription_plans"("tenant_id", "active");

ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable: member_subscriptions
CREATE TABLE "member_subscriptions" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "member_id" TEXT NOT NULL,
  "plan_id" TEXT NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'active',
  "stripe_subscription_id" VARCHAR(100),
  "stripe_customer_id" VARCHAR(100),
  "current_period_end" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "member_subscriptions_member_id_plan_id_key" ON "member_subscriptions"("member_id", "plan_id");
CREATE INDEX "member_subscriptions_tenant_id_status_idx" ON "member_subscriptions"("tenant_id", "status");
CREATE INDEX "member_subscriptions_stripe_subscription_id_idx" ON "member_subscriptions"("stripe_subscription_id");

ALTER TABLE "member_subscriptions" ADD CONSTRAINT "member_subscriptions_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "member_subscriptions" ADD CONSTRAINT "member_subscriptions_member_id_fkey"
  FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "member_subscriptions" ADD CONSTRAINT "member_subscriptions_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
