-- Phase 2: ポータルメインカテゴリー
ALTER TABLE tenants ADD COLUMN portal_category VARCHAR(50);

-- Phase 3: 団体レベルの地域タグ（イベント・ブログの area_tags とは別フィールド）
ALTER TABLE tenants ADD COLUMN tenant_area_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Phase 4: 参加者評価・参加データ
ALTER TABLE tenant_reviews ADD COLUMN solo_participation VARCHAR(10);
ALTER TABLE tenant_reviews ADD COLUMN skill_level SMALLINT;
