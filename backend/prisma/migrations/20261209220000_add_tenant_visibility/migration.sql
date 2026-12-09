-- タスク1: Tenantに公開設定フラグを追加（BusinessInfoとは独立して保存可能）
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS representative_name_public BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS address_public             BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS phone_public               BOOLEAN NOT NULL DEFAULT true;
