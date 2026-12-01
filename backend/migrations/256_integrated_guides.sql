CREATE TABLE IF NOT EXISTS guides (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
    category TEXT NOT NULL CHECK (char_length(category) <= 80),
    sort_order BIGINT NOT NULL,
    content TEXT NOT NULL CHECK (octet_length(content) <= 1048576),
    revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
    published_title TEXT,
    published_category TEXT,
    published_sort_order BIGINT,
    published_content TEXT,
    -- Match a non-White_Space Unicode code point, independently of database locale.
    CONSTRAINT guides_published_body_nonblank CHECK (
        published_content COLLATE "C" ~ U&'[^\0009-\000D\0020\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000]'
    ),
    CHECK (num_nonnulls(published_title, published_category, published_sort_order, published_content) IN (0, 4))
);
