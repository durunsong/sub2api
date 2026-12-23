-- Procurement metadata only. Do not infer ownership from gateway configuration.
CREATE TABLE IF NOT EXISTS upstream_suppliers (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    version BIGINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS upstream_supplier_name ON upstream_suppliers (lower(btrim(name)));
CREATE TABLE IF NOT EXISTS upstream_supplier_accounts (
    account_id BIGINT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    supplier_id BIGINT NOT NULL REFERENCES upstream_suppliers(id)
);
CREATE INDEX IF NOT EXISTS upstream_supplier_members ON upstream_supplier_accounts (supplier_id, account_id);
