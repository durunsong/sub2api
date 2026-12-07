package repository

import (
	"context"
	"database/sql"
	"errors"
	"regexp"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

type guideRepository struct{ db *sql.DB }

func NewGuideRepository(db *sql.DB) service.GuideRepository { return &guideRepository{db: db} }

const draftColumns = `id, COALESCE(slug, ''), title, category, sort_order, content, revision, published_title IS NOT NULL,
 (title, category, sort_order, content) IS DISTINCT FROM (published_title, published_category, published_sort_order, published_content)`

func scanGuideDraft(row interface{ Scan(...any) error }) (service.GuideDraft, error) {
	var d service.GuideDraft
	err := row.Scan(&d.ID, &d.Slug, &d.Title, &d.Category, &d.SortOrder, &d.Content, &d.Revision, &d.Published, &d.HasChanges)
	return d, err
}

func (r *guideRepository) ListDrafts(ctx context.Context) ([]service.GuideDraft, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT `+draftColumns+` FROM guides ORDER BY sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []service.GuideDraft{}
	for rows.Next() {
		d, err := scanGuideDraft(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *guideRepository) ListPublished(ctx context.Context) ([]service.GuideSummary, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT id, slug, published_title, published_category, published_sort_order FROM guides WHERE published_title IS NOT NULL ORDER BY published_sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []service.GuideSummary{}
	for rows.Next() {
		var g service.GuideSummary
		if err := rows.Scan(&g.ID, &g.Slug, &g.Title, &g.Category, &g.SortOrder); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

func (r *guideRepository) SearchPublished(ctx context.Context, query string) ([]service.GuideSearchResult, error) {
	// PostgreSQL's i and q flags match case-insensitively and quote the entire query.
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, slug, published_title, published_category, published_content
		FROM guides WHERE published_title IS NOT NULL AND (published_title ~ $1 OR published_content ~ $1)
		ORDER BY (published_title ~ $1) DESC, published_sort_order, id LIMIT 12`, "(?iq)"+query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	needle := regexp.MustCompile("(?i)" + regexp.QuoteMeta(query))
	hits := []service.GuideSearchResult{}
	for rows.Next() {
		var hit service.GuideSearchResult
		var body []byte
		if err := rows.Scan(&hit.ID, &hit.Slug, &hit.Title, &hit.Category, &body); err != nil {
			return nil, err
		}
		hit.Snippet, err = guideSnippet(body, needle)
		if err != nil {
			return nil, err
		}
		if hit.Snippet == "" {
			hit.Snippet = hit.Title
		}
		hits = append(hits, hit)
	}
	return hits, rows.Err()
}

func (r *guideRepository) Published(ctx context.Context, id string) (service.GuideDetail, error) {
	var g service.GuideDetail
	err := r.db.QueryRowContext(ctx, `SELECT id, slug, published_title, published_category, published_sort_order, published_content FROM guides WHERE (id=$1 OR slug=$1) AND published_title IS NOT NULL ORDER BY (id=$1) DESC LIMIT 1`, id).Scan(&g.ID, &g.Slug, &g.Title, &g.Category, &g.SortOrder, &g.Content)
	if errors.Is(err, sql.ErrNoRows) {
		err = service.ErrGuideNotFound
	}
	return g, err
}

func (r *guideRepository) Create(ctx context.Context, f service.GuideFields) (service.GuideDraft, error) {
	return scanGuideDraft(r.db.QueryRowContext(ctx, `INSERT INTO guides (title, category, sort_order, content) VALUES ($1,$2,$3,$4) RETURNING `+draftColumns, f.Title, f.Category, f.SortOrder, f.Content))
}

func (r *guideRepository) Update(ctx context.Context, id string, revision int64, f service.GuideFields) (service.GuideDraft, error) {
	d, err := scanGuideDraft(r.db.QueryRowContext(ctx, `UPDATE guides SET title=$3, category=$4, sort_order=$5, content=$6, revision=revision+1 WHERE id=$1 AND revision=$2 RETURNING `+draftColumns, id, revision, f.Title, f.Category, f.SortOrder, f.Content))
	return d, r.writeError(ctx, id, err)
}

func (r *guideRepository) SetPublished(ctx context.Context, id string, revision int64, published bool) (service.GuideDraft, error) {
	snapshot := `(NULL, NULL, NULL, NULL)`
	if published {
		snapshot = `(title, category, sort_order, content)`
	}
	d, err := scanGuideDraft(r.db.QueryRowContext(ctx, `UPDATE guides SET (published_title, published_category, published_sort_order, published_content) = `+snapshot+`, revision=revision+1 WHERE id=$1 AND revision=$2 RETURNING `+draftColumns, id, revision))
	var constraint *pq.Error
	if errors.As(err, &constraint) && constraint.Constraint == "guides_published_body_nonblank" {
		return d, service.ErrGuideEmptyBody
	}

	return d, r.writeError(ctx, id, err)
}

func (r *guideRepository) Delete(ctx context.Context, id string, revision int64) error {
	var deleted string
	err := r.db.QueryRowContext(ctx, `DELETE FROM guides WHERE id=$1 AND revision=$2 AND published_title IS NULL RETURNING id`, id, revision).Scan(&deleted)
	return r.writeError(ctx, id, err)
}

// Only classify a rejected write. The revision and publication guards are part of the mutation itself.
func (r *guideRepository) writeError(ctx context.Context, id string, err error) error {
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	var exists bool
	if err := r.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM guides WHERE id=$1)`, id).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return service.ErrGuideNotFound
	}
	return service.ErrGuideConflict
}
