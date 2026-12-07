-- Allocate a public address only on first publication, then keep it across edits.
ALTER TABLE guides ADD COLUMN slug TEXT;
CREATE UNIQUE INDEX guides_slug_unique ON guides (slug) WHERE slug IS NOT NULL;

CREATE FUNCTION assign_guide_slug() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    base TEXT;
    candidate TEXT;
    suffix INTEGER := 2;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.slug IS NOT NULL THEN
        NEW.slug := OLD.slug;
        RETURN NEW;
    END IF;
    NEW.slug := NULL;
    IF NEW.published_title IS NULL THEN
        RETURN NEW;
    END IF;

    -- Publishing is rare; serialize allocation to make duplicate titles safe.
    PERFORM pg_advisory_xact_lock(hashtextextended('sub2api:guide-slug', 0));
    base := trim(both '-' FROM regexp_replace(lower(normalize(NEW.published_title, NFC)), '[^[:alnum:]]+', '-', 'g'));
    base := rtrim(left(base, 80), '-');
    IF base = '' THEN base := 'article'; END IF;
    IF base = 'search' OR base ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        base := 'guide-' || base;
    END IF;
    candidate := base;
    WHILE candidate = NEW.id OR EXISTS (SELECT 1 FROM guides WHERE slug = candidate OR id = candidate) LOOP
        candidate := base || '-' || suffix;
        suffix := suffix + 1;
    END LOOP;
    NEW.slug := candidate;
    RETURN NEW;
END;
$$;

CREATE TRIGGER guides_assign_slug BEFORE INSERT OR UPDATE ON guides
FOR EACH ROW EXECUTE FUNCTION assign_guide_slug();

-- Deterministic allocation for the published library; drafts stay private.
DO $$
DECLARE guide_id TEXT;
BEGIN
    FOR guide_id IN SELECT id FROM guides WHERE published_title IS NOT NULL ORDER BY published_sort_order, id LOOP
        UPDATE guides SET published_title = published_title WHERE id = guide_id;
    END LOOP;
END;
$$;

ALTER TABLE guides ADD CONSTRAINT guides_published_slug_required
CHECK (published_title IS NULL OR slug IS NOT NULL);
