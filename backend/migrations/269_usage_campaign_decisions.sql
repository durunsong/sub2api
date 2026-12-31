-- Zero-credit explanations belong to the original wallet settlement, not to
-- the current campaign settings. Existing requests deliberately remain NULL.
ALTER TABLE usage_balance_settlements
    ADD COLUMN IF NOT EXISTS campaign_order_id BIGINT,
    ADD COLUMN IF NOT EXISTS campaign_reason TEXT;
