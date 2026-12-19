ALTER TABLE user_subscriptions
    ADD COLUMN IF NOT EXISTS auto_reset_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE user_subscription_reset_cards
    ADD COLUMN IF NOT EXISTS auto_consumed BOOLEAN NOT NULL DEFAULT FALSE;
