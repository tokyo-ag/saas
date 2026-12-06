-- 性別変更履歴テーブル
-- 管理者による性別変更を記録し、変更追跡を可能にする

CREATE TABLE "member_gender_history" (
  "id"                    TEXT NOT NULL,
  "member_id"             TEXT NOT NULL,
  "tenant_id"             TEXT NOT NULL,
  "from_gender"           VARCHAR(20),
  "to_gender"             VARCHAR(20),
  "changed_at"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "changed_by_account_id" TEXT,

  CONSTRAINT "member_gender_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_gender_history_member_id_fkey"
    FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE
);

CREATE INDEX "member_gender_history_member_id_idx" ON "member_gender_history"("member_id");
