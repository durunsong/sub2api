-- New-account signals only. No changes to existing users, keys, access bans or IP quotas.
CREATE TABLE IF NOT EXISTS signup_events (
 id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
 user_id BIGINT, ip TEXT NOT NULL, browser TEXT NOT NULL, device TEXT NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('success','verified','denied','attempt')),
 hits TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS signup_events_ip ON signup_events(ip,at);
CREATE INDEX IF NOT EXISTS signup_events_browser ON signup_events(browser,at);
CREATE INDEX IF NOT EXISTS signup_events_device ON signup_events(device,at);
CREATE INDEX IF NOT EXISTS signup_events_at ON signup_events(at);
CREATE TABLE IF NOT EXISTS signup_overrides (
 kind TEXT NOT NULL CHECK(kind IN ('browser','device','ip','hold','pair')), digest TEXT NOT NULL,
 note TEXT NOT NULL, automatic BOOLEAN NOT NULL DEFAULT FALSE, until_at TIMESTAMPTZ, PRIMARY KEY(kind,digest)
);
CREATE TABLE IF NOT EXISTS signup_proofs (
 browser TEXT PRIMARY KEY, ip TEXT NOT NULL, until_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS login_failure_windows (
 subject TEXT PRIMARY KEY, failures INTEGER NOT NULL, until_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS login_failure_windows_expiry ON login_failure_windows(until_at);
