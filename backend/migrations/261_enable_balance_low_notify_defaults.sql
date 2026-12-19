-- One-time rollout: enable the global switch, not individual users or recipients.
-- Existing zero (including 0.00000000 written by the settings form) cannot trigger a crossing.
INSERT INTO settings (key, value, updated_at)
VALUES ('balance_low_notify_enabled', 'true', NOW()),
       ('balance_low_notify_threshold', '1', NOW())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
WHERE (EXCLUDED.key = 'balance_low_notify_enabled' AND settings.value IS DISTINCT FROM 'true')
   OR (EXCLUDED.key = 'balance_low_notify_threshold' AND
       (COALESCE(BTRIM(settings.value), '') = '' OR BTRIM(settings.value) ~ '^0+([.]0+)?$'));
