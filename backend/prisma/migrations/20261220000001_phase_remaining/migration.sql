-- Phase remaining: plan-based noindex enforcement + slug change history

-- Add index_exempt column: when true, tenant is indexed even on free plan (e.g. COMIU platform itself)
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS index_exempt BOOLEAN NOT NULL DEFAULT FALSE;

-- Mark COMIU公式サイト as exempt from plan-based noindex
UPDATE tenants SET index_exempt = TRUE WHERE code = '53978920';

-- Create slug change history table for audit and redirect support
CREATE TABLE IF NOT EXISTS tenant_slug_history (
  id TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  tenant_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  old_slug VARCHAR(80) NOT NULL,
  new_slug VARCHAR(80) NOT NULL,
  changed_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT tenant_slug_history_pkey PRIMARY KEY (id),
  CONSTRAINT tenant_slug_history_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS tenant_slug_history_tenant_id_idx ON tenant_slug_history(tenant_id);
CREATE INDEX IF NOT EXISTS tenant_slug_history_old_slug_idx ON tenant_slug_history(old_slug);
