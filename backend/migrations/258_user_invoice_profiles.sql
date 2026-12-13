-- Keep billing details out of generic user reads and authentication caches.
CREATE TABLE user_invoice_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    account_name VARCHAR(200) NOT NULL,
    bank_name VARCHAR(200) NOT NULL,
    bank_account VARCHAR(80) NOT NULL,
    credit_code VARCHAR(64) NOT NULL,
    bank_address VARCHAR(300) NOT NULL,
    company_address VARCHAR(300) NOT NULL,
    phone VARCHAR(64) NOT NULL,
    version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
