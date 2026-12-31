-- No seed, no historical grants. Revisions are immutable, including pauses.
CREATE TABLE IF NOT EXISTS recharge_campaign_versions (
    revision BIGINT PRIMARY KEY,
    campaign BIGINT NOT NULL,
    config JSONB NOT NULL,
    effective_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS recharge_campaign_effective ON recharge_campaign_versions(effective_at DESC, revision DESC);

-- Gross issuance does not recycle revoked or expired lots. The conditional
-- increment and the unique order insert commit together.
CREATE TABLE IF NOT EXISTS recharge_campaign_budgets (
    campaign BIGINT PRIMARY KEY,
    issued NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK (issued >= 0)
);

-- A qualifying payment is a contribution and, on upgrade, a spending lot.
CREATE TABLE IF NOT EXISTS recharge_campaign_orders (
    order_id BIGINT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    campaign BIGINT NOT NULL,
    revision BIGINT NOT NULL REFERENCES recharge_campaign_versions(revision),
    principal BIGINT NOT NULL CHECK (principal > 0), -- CNY fen, before fees
    refunded BIGINT NOT NULL DEFAULT 0 CHECK (refunded BETWEEN 0 AND principal),
    granted NUMERIC(20,8) NOT NULL CHECK (granted >= 0), -- USD
    withheld NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (withheld >= 0),
    used NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (used >= 0),
    revoked NUMERIC(20,8) NOT NULL DEFAULT 0 CHECK (revoked >= 0),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (used + revoked <= granted)
);
CREATE INDEX IF NOT EXISTS recharge_campaign_user ON recharge_campaign_orders(user_id,campaign,expires_at);
CREATE INDEX IF NOT EXISTS recharge_campaign_budget ON recharge_campaign_orders(campaign);
CREATE TABLE IF NOT EXISTS recharge_campaign_spends (
    order_id BIGINT NOT NULL REFERENCES recharge_campaign_orders(order_id),
    user_id BIGINT NOT NULL,
    api_key_id BIGINT NOT NULL,
    request_id VARCHAR(255) NOT NULL,
    group_id BIGINT NOT NULL,
    amount NUMERIC(20,8) NOT NULL CHECK (amount > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(order_id,api_key_id,request_id)
);
CREATE INDEX IF NOT EXISTS recharge_campaign_spend_history ON recharge_campaign_spends(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS recharge_campaign_order_history ON recharge_campaign_orders(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS recharge_campaign_spend_request ON recharge_campaign_spends(user_id,api_key_id,request_id);
