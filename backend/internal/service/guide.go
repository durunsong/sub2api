package service

import (
	"context"

	apperrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

var (
	ErrGuideEmptyBody = apperrors.BadRequest("GUIDE_EMPTY_BODY", "Add Markdown content before publishing")
	ErrGuideNotFound  = apperrors.NotFound("GUIDE_NOT_FOUND", "Guide not found")
	ErrGuideConflict  = apperrors.Conflict("GUIDE_CONFLICT", "Guide revision or publication state has changed; reload the draft")
)

type GuideSummary struct {
	ID        string `json:"id"`
	Slug      string `json:"slug"`
	Title     string `json:"title"`
	Category  string `json:"category"`
	SortOrder int64  `json:"sort_order"`
}

type GuideSearchResult struct {
	ID       string `json:"id"`
	Slug     string `json:"slug"`
	Title    string `json:"title"`
	Category string `json:"category"`
	Snippet  string `json:"snippet"`
}

type GuideFields struct {
	Title     string `json:"title"`
	Category  string `json:"category"`
	SortOrder int64  `json:"sort_order"`
	Content   string `json:"content"`
}

type GuideDetail struct {
	ID   string `json:"id"`
	Slug string `json:"slug"`
	GuideFields
}

type GuideDraft struct {
	GuideDetail
	Revision   int64 `json:"revision"`
	Published  bool  `json:"published"`
	HasChanges bool  `json:"has_changes"`
}

type GuideRepository interface {
	SearchPublished(ctx context.Context, query string) ([]GuideSearchResult, error)
	ListPublished(context.Context) ([]GuideSummary, error)
	Published(ctx context.Context, id string) (GuideDetail, error)
	ListDrafts(context.Context) ([]GuideDraft, error)
	Create(context.Context, GuideFields) (GuideDraft, error)
	Update(ctx context.Context, id string, revision int64, fields GuideFields) (GuideDraft, error)
	SetPublished(ctx context.Context, id string, revision int64, published bool) (GuideDraft, error)
	Delete(ctx context.Context, id string, revision int64) error
}
