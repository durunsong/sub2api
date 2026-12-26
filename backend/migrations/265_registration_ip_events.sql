-- Only self-service signups while the policy is enabled. No historical backfill.
CREATE TABLE IF NOT EXISTS registration_ip_events (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    address_hash CHAR(64) NOT NULL,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX IF NOT EXISTS registration_ip_events_window_idx
    ON registration_ip_events (address_hash, registered_at);
CREATE INDEX IF NOT EXISTS registration_ip_events_cleanup_idx
    ON registration_ip_events (registered_at);
