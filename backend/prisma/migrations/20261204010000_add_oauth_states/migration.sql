-- CreateTable: oauth_states
-- OAuth state をDB永続化することで、サーバー再起動・複数インスタンスに対応する
CREATE TABLE "oauth_states" (
  "id" TEXT NOT NULL,
  "nonce" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "admin_account_id" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "oauth_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "oauth_states_nonce_key" ON "oauth_states"("nonce");
CREATE INDEX "oauth_states_nonce_idx" ON "oauth_states"("nonce");
CREATE INDEX "oauth_states_expires_at_idx" ON "oauth_states"("expires_at");
