-- CreateTable: line_scenarios
CREATE TABLE "line_scenarios" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "trigger_type" VARCHAR(20) NOT NULL,
    "trigger_value" VARCHAR(100),
    "nodes" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "line_scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable: line_chat_sessions
CREATE TABLE "line_chat_sessions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "line_user_id" VARCHAR(100) NOT NULL,
    "scenario_id" TEXT NOT NULL,
    "current_node_id" VARCHAR(50) NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "line_chat_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: line_blasts
CREATE TABLE "line_blasts" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "filter" JSONB NOT NULL DEFAULT '{}',
    "message" JSONB NOT NULL DEFAULT '{}',
    "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
    "target_count" INTEGER,
    "sent_count" INTEGER,
    "failed_count" INTEGER,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "line_blasts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "line_scenarios_tenant_id_idx" ON "line_scenarios"("tenant_id");

-- CreateIndex
CREATE INDEX "line_chat_sessions_tenant_id_line_user_id_idx" ON "line_chat_sessions"("tenant_id", "line_user_id");

-- CreateIndex
CREATE INDEX "line_chat_sessions_scenario_id_idx" ON "line_chat_sessions"("scenario_id");

-- CreateIndex
CREATE INDEX "line_blasts_tenant_id_idx" ON "line_blasts"("tenant_id");

-- AddForeignKey
ALTER TABLE "line_scenarios" ADD CONSTRAINT "line_scenarios_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "line_chat_sessions" ADD CONSTRAINT "line_chat_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "line_chat_sessions" ADD CONSTRAINT "line_chat_sessions_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "line_scenarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "line_blasts" ADD CONSTRAINT "line_blasts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: members (配信同意管理)
ALTER TABLE "members" ADD COLUMN IF NOT EXISTS "line_marketing_consent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "members" ADD COLUMN IF NOT EXISTS "line_marketing_opt_out_at" TIMESTAMP(3);
