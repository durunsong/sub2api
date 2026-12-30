-- Only completed reports are persisted. First successful claim/open wins the snapshot.
CREATE TABLE IF NOT EXISTS user_annual_reports (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    report_year SMALLINT NOT NULL,
    snapshot JSONB NOT NULL,
    shown_at TIMESTAMPTZ,
    viewed_at TIMESTAMPTZ,
    remind_later BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (user_id, report_year)
);
