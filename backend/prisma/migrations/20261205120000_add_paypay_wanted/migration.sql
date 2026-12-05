-- PayPay利用希望フラグ（団体管理者が設定する）
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "paypay_wanted" BOOLEAN NOT NULL DEFAULT FALSE;
