-- PayPayをCOMIU PAYの標準決済手段に変更
-- paypay_enabled / paypay_wanted のデフォルトをtrueに変更し、
-- 既存のPROプランテナントを原則ONに設定する。
-- Stripe側のpaypay_payments capability が active でない限り
-- 実際の決済画面にはPayPayが表示されないため、非破壊的な変更。

-- カラムデフォルト値を変更
ALTER TABLE "tenants"
  ALTER COLUMN "paypay_enabled" SET DEFAULT true,
  ALTER COLUMN "paypay_wanted" SET DEFAULT true;

-- 既存のPROプランテナントをONに設定（意図的にOFFにした団体も含む）
-- Stripe capability チェックが最終的なゲートキーパーとなるため安全
UPDATE "tenants"
SET
  "paypay_enabled" = true,
  "paypay_wanted"  = true
WHERE "plan" = 'pro'
  AND "deleted_at" IS NULL;
