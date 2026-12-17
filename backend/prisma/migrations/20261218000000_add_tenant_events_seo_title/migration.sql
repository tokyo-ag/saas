-- AlterTable
ALTER TABLE "tenants" ADD COLUMN "events_seo_title" VARCHAR(160);
ALTER TABLE "tenants" ALTER COLUMN "events_seo_description" TYPE VARCHAR(320);
