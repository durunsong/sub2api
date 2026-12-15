-- 展示倍率独立配置，不从计费倍率回填。0 表示隐藏。
ALTER TABLE groups ADD COLUMN IF NOT EXISTS display_multiplier NUMERIC(10,4) NOT NULL DEFAULT 0
    CHECK (display_multiplier BETWEEN 0 AND 999999.9999);
