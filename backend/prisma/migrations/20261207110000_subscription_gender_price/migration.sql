-- サブスクプランに性別別月額料金と性別別Stripe価格IDを追加

ALTER TABLE "subscription_plans"
  ADD COLUMN "monthly_price_male"    INTEGER,
  ADD COLUMN "monthly_price_female"  INTEGER,
  ADD COLUMN "stripe_price_id_male"  VARCHAR(100),
  ADD COLUMN "stripe_price_id_female" VARCHAR(100);
