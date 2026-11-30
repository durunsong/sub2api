-- Permanent, model-normalized token quota. Existing subscriptions stay unchanged.
-- Subscription redeem codes snapshot a pack in value; 1e12 needs 13 integer digits.
ALTER TABLE redeem_codes ALTER COLUMN value TYPE NUMERIC(24,8);
ALTER TABLE groups ADD COLUMN IF NOT EXISTS token_quota JSONB NOT NULL DEFAULT '{}';
ALTER TABLE user_subscriptions ADD COLUMN IF NOT EXISTS token_quota_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_subscriptions ADD COLUMN IF NOT EXISTS token_quota_total NUMERIC(24,8) NOT NULL DEFAULT 0;
ALTER TABLE user_subscriptions ADD COLUMN IF NOT EXISTS token_quota_used NUMERIC(24,8) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS subscription_token_grants (
    id BIGSERIAL PRIMARY KEY,
    user_subscription_id BIGINT NOT NULL REFERENCES user_subscriptions(id),
    amount NUMERIC(24,8) NOT NULL CHECK (amount > 0),
    source_type TEXT NOT NULL,
    source_reference TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    voided_at TIMESTAMPTZ,
    refunded_tokens NUMERIC(24,8) NOT NULL DEFAULT 0 CHECK (refunded_tokens >= 0 AND refunded_tokens <= amount),
    UNIQUE (source_type, source_reference)
);
CREATE INDEX IF NOT EXISTS idx_subscription_token_grants_subscription
    ON subscription_token_grants (user_subscription_id);
