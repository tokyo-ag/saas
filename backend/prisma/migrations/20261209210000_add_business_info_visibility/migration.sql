-- 特定商取引法に基づく表記の項目別公開設定フラグ
-- DEFAULT true により既存団体の公開状態を維持する
ALTER TABLE business_info
  ADD COLUMN IF NOT EXISTS representative_name_public BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS address_public             BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS phone_public               BOOLEAN NOT NULL DEFAULT true;
