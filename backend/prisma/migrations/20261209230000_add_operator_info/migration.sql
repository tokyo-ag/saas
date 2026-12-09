-- タスク2: COMIU運営元事業者情報をOfficialSiteSettingに追加
ALTER TABLE official_site_settings
  ADD COLUMN IF NOT EXISTS operator_name        TEXT,
  ADD COLUMN IF NOT EXISTS operator_phone       VARCHAR(50),
  ADD COLUMN IF NOT EXISTS inquiry_email        VARCHAR(255),
  ADD COLUMN IF NOT EXISTS operator_name_public BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS address_public       BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS phone_public         BOOLEAN NOT NULL DEFAULT true;
