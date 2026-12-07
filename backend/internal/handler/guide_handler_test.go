package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type guideHandlerRepo struct{ service.GuideRepository }

func (guideHandlerRepo) ListPublished(context.Context) ([]service.GuideSummary, error) {
	return []service.GuideSummary{{ID: "guide", Slug: "intro", Title: "Intro", Category: "Start", SortOrder: 2}}, nil
}

func (guideHandlerRepo) Published(context.Context, string) (service.GuideDetail, error) {
	return service.GuideDetail{}, service.ErrGuideNotFound
}

func (guideHandlerRepo) SetPublished(_ context.Context, id string, rev int64, publish bool) (service.GuideDraft, error) {
	if rev != 2 {
		return service.GuideDraft{}, service.ErrGuideConflict
	}
	return service.GuideDraft{GuideDetail: service.GuideDetail{ID: id, Slug: "intro", GuideFields: service.GuideFields{Title: "Intro", Category: "Start", SortOrder: 2, Content: "Body"}}, Revision: 3, Published: publish}, nil
}

func TestGuideHandlerEnvelopeAndRevision(t *testing.T) {
	h := NewGuideHandler(guideHandlerRepo{})
	r := gin.New()
	r.GET("/guides", h.List)
	r.GET("/guides/:id", h.Get)
	r.POST("/admin/guides/:id/publish", h.Publish)
	r.PUT("/admin/guides/:id", h.Update)
	r.DELETE("/admin/guides/:id", h.Delete)
	for _, tc := range []struct {
		method, path, body string
		status             int
		json               string
	}{
		{"GET", "/guides", "", 200, `{"code":0,"message":"success","data":[{"id":"guide","slug":"intro","title":"Intro","category":"Start","sort_order":2}]}`},
		{"GET", "/guides/missing", "", 404, ""},
		{"POST", "/admin/guides/guide/publish", `{"revision":2}`, 200, `{"code":0,"message":"success","data":{"id":"guide","slug":"intro","title":"Intro","category":"Start","sort_order":2,"content":"Body","revision":3,"published":true,"has_changes":false}}`},
		{"POST", "/admin/guides/guide/publish", `{"revision":1}`, 409, ""},
		{"POST", "/admin/guides/guide/publish", `{}`, 400, ""}, {"PUT", "/admin/guides/guide", `{"revision":1,"title":"Title"}`, 400, ""}, {"DELETE", "/admin/guides/guide?revision=0", "", 400, ""}, {"DELETE", "/admin/guides/guide", "", 400, ""},
	} {
		t.Run(tc.method+tc.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			r.ServeHTTP(w, req)
			require.Equal(t, tc.status, w.Code)
			if tc.json != "" {
				require.JSONEq(t, tc.json, w.Body.String())
			}
		})
	}
}

func (guideHandlerRepo) Create(_ context.Context, f service.GuideFields) (service.GuideDraft, error) {
	return service.GuideDraft{GuideDetail: service.GuideDetail{ID: "new", GuideFields: f}, Revision: 1, HasChanges: true}, nil
}

func TestGuideHandlerInputBounds(t *testing.T) {
	h := NewGuideHandler(guideHandlerRepo{})
	r := gin.New()
	r.POST("/guides", h.Create)
	title, category := strings.Repeat("🌱", 160), strings.Repeat("类", 80)
	body := strings.Repeat("🌱", 1<<18)
	for _, tc := range []struct {
		name, title, category, body string
		status                      int
	}{
		{"inclusive", "　" + title + " ", " " + category + "　", body, 201}, {"empty draft", " Draft ", "  ", "", 201}, {"empty title", "　", "", "", 400}, {"long title", title + "a", "", "", 400}, {"long category", "A", category + "a", "", 400}, {"long content", "A", "", body + "a", 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			payload, err := json.Marshal(service.GuideFields{Title: tc.title, Category: tc.category, Content: tc.body})
			require.NoError(t, err)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest("POST", "/guides", bytes.NewReader(payload)))
			require.Equal(t, tc.status, w.Code)
			var result struct {
				Code int
				Data service.GuideDraft
			}
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &result))
			if tc.status == 201 {
				require.Zero(t, result.Code)
				require.Equal(t, strings.TrimSpace(tc.title), result.Data.Title)
				require.Equal(t, strings.TrimSpace(tc.category), result.Data.Category)
				require.True(t, tc.body == result.Data.Content)
			} else {
				require.Equal(t, 400, result.Code)
			}
		})
	}
}
