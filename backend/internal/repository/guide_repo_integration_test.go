//go:build integration

package repository

import (
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/server/routes"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/Wei-Shaw/sub2api/migrations"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestGuideRepositoryPublication(t *testing.T) {
	ctx := t.Context()
	repo := NewGuideRepository(integrationDB)
	original := service.GuideFields{Title: "First", Category: "Start", SortOrder: 4, Content: "# Live\n"}
	edited := service.GuideFields{Title: "Next", Category: "Advanced", SortOrder: -1, Content: "# Draft\n"}
	a, err := repo.Create(ctx, original)
	require.NoError(t, err)
	require.Positive(t, a.Revision)
	require.False(t, a.Published)
	require.True(t, a.HasChanges)
	_, err = repo.Published(ctx, a.ID)
	require.ErrorIs(t, err, service.ErrGuideNotFound)
	listed, err := repo.ListPublished(ctx)
	require.NoError(t, err)
	require.Empty(t, listed)
	p, err := repo.SetPublished(ctx, a.ID, a.Revision, true)
	require.NoError(t, err)
	require.True(t, p.Published)
	require.False(t, p.HasChanges)
	require.Greater(t, p.Revision, a.Revision)
	b, err := repo.Create(ctx, service.GuideFields{Title: "Other", Category: "Help", SortOrder: 1, Content: "More"})
	require.NoError(t, err)
	b, err = repo.SetPublished(ctx, b.ID, b.Revision, true)
	require.NoError(t, err)
	d, err := repo.Update(ctx, a.ID, p.Revision, edited)
	require.NoError(t, err)
	require.True(t, d.HasChanges)
	require.True(t, d.Published)
	drafts, err := repo.ListDrafts(ctx)
	require.NoError(t, err)
	require.Equal(t, []service.GuideDraft{d, b}, drafts)
	live, err := repo.Published(ctx, a.ID)
	require.NoError(t, err)
	require.Equal(t, original, live.GuideFields)
	listed, err = repo.ListPublished(ctx)
	require.NoError(t, err)
	require.Equal(t, []service.GuideSummary{{ID: b.ID, Slug: "other", Title: "Other", Category: "Help", SortOrder: 1}, {ID: a.ID, Slug: "first", Title: "First", Category: "Start", SortOrder: 4}}, listed)
	_, err = repo.Update(ctx, a.ID, p.Revision, original)
	require.ErrorIs(t, err, service.ErrGuideConflict)
	for _, publish := range []bool{true, false} {
		_, err = repo.SetPublished(ctx, a.ID, p.Revision, publish)
		require.ErrorIs(t, err, service.ErrGuideConflict)
	}
	require.ErrorIs(t, repo.Delete(ctx, a.ID, d.Revision), service.ErrGuideConflict)
	p, err = repo.SetPublished(ctx, a.ID, d.Revision, true)
	require.NoError(t, err)
	require.False(t, p.HasChanges)
	live, err = repo.Published(ctx, a.ID)
	require.NoError(t, err)
	require.Equal(t, edited, live.GuideFields)
	listed, err = repo.ListPublished(ctx)
	require.NoError(t, err)
	require.Equal(t, a.ID, listed[0].ID)
	u, err := repo.SetPublished(ctx, a.ID, p.Revision, false)
	require.NoError(t, err)
	require.False(t, u.Published)
	require.Equal(t, edited, u.GuideFields)
	_, err = repo.Published(ctx, a.ID)
	require.ErrorIs(t, err, service.ErrGuideNotFound)
	listed, err = repo.ListPublished(ctx)
	require.NoError(t, err)
	require.Len(t, listed, 1)
	require.Equal(t, b.ID, listed[0].ID)
	require.ErrorIs(t, repo.Delete(ctx, a.ID, p.Revision), service.ErrGuideConflict)
	require.NoError(t, repo.Delete(ctx, a.ID, u.Revision))
	require.ErrorIs(t, repo.Delete(ctx, a.ID, u.Revision), service.ErrGuideNotFound)
	b, err = repo.SetPublished(ctx, b.ID, b.Revision, false)
	require.NoError(t, err)
	require.NoError(t, repo.Delete(ctx, b.ID, b.Revision))
}

func TestGuideRepositoryConcurrentWriters(t *testing.T) {
	ctx := t.Context()
	repo := NewGuideRepository(integrationDB)
	a, err := repo.Create(ctx, service.GuideFields{Title: "Original"})
	require.NoError(t, err)
	start := make(chan struct{})
	results := make(chan error, 2)
	for _, title := range []string{"First writer", "Second writer"} {
		go func() {
			<-start
			_, err := repo.Update(ctx, a.ID, a.Revision, service.GuideFields{Title: title})
			results <- err
		}()
	}
	close(start)
	first, second := <-results, <-results
	if first != nil {
		first, second = second, first
	}
	require.NoError(t, first)
	require.ErrorIs(t, second, service.ErrGuideConflict)
	require.NoError(t, repo.Delete(ctx, a.ID, a.Revision+1))
}

func TestGuideRepositoryHTTPPublication(t *testing.T) {
	r := gin.New()
	v1 := r.Group("/api/v1")
	h := &handler.Handlers{Guides: handler.NewGuideHandler(NewGuideRepository(integrationDB)), Admin: &handler.AdminHandlers{}}
	next := func(c *gin.Context) { c.Next() }
	routes.RegisterUserRoutes(v1, h, next, next, nil, nil, next)
	routes.RegisterAdminRoutes(v1, h, next, next, next, nil, nil)
	call := func(method, path, body string, status int) json.RawMessage {
		t.Helper()
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		r.ServeHTTP(w, req)
		require.Equal(t, status, w.Code, w.Body.String())
		var envelope struct {
			Code int             `json:"code"`
			Data json.RawMessage `json:"data"`
		}
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &envelope))
		if status < 400 {
			require.Zero(t, envelope.Code)
		} else {
			require.Equal(t, status, envelope.Code)
		}
		return envelope.Data
	}
	const admin = "/admin/guides"
	require.JSONEq(t, `[]`, string(call("GET", "/guides", "", 200)))
	created := call("POST", admin, `{"title":"Live","category":"Start","sort_order":0,"content":"Body"}`, 201)
	var draft service.GuideDraft
	require.NoError(t, json.Unmarshal(created, &draft))
	require.NotEmpty(t, draft.ID)
	edit, read := admin+"/"+draft.ID, "/guides/"+draft.ID
	call("GET", read, "", 404)
	call("POST", edit+"/publish", `{"revision":1}`, 200)
	updated := call("PUT", edit, `{"title":"Draft","category":"New","sort_order":3,"content":"Edited","revision":2}`, 200)
	require.JSONEq(t, `[{"id":"`+draft.ID+`","slug":"live","title":"Draft","category":"New","sort_order":3,"content":"Edited","revision":3,"published":true,"has_changes":true}]`, string(call("GET", admin, "", 200)))
	require.JSONEq(t, "["+string(updated)+"]", string(call("GET", admin, "", 200)))
	call("POST", edit+"/publish", `{"revision":2}`, 409)
	require.JSONEq(t, `{"id":"`+draft.ID+`","slug":"live","title":"Live","category":"Start","sort_order":0,"content":"Body"}`, string(call("GET", read, "", 200)))
	call("DELETE", edit+"?revision=3", "", 409)
	call("PUT", edit, `{"title":"Blank","category":"","sort_order":0,"content":" \t\r\n\u00a0\u3000","revision":3}`, 200)
	call("POST", edit+"/publish", `{"revision":3}`, 409)
	call("POST", edit+"/publish", `{"revision":4}`, 400)
	require.JSONEq(t, `{"id":"`+draft.ID+`","slug":"live","title":"Live","category":"Start","sort_order":0,"content":"Body"}`, string(call("GET", read, "", 200)))
	withdrawn := call("POST", edit+"/unpublish", `{"revision":4}`, 200)
	require.NoError(t, json.Unmarshal(withdrawn, &draft))
	require.False(t, draft.Published)
	require.Equal(t, int64(5), draft.Revision)
	call("GET", read, "", 404)
	call("DELETE", edit+"?revision=3", "", 409)
	call("DELETE", edit+"?revision=5", "", 200)
	require.JSONEq(t, `[]`, string(call("GET", admin, "", 200)))
}

func TestGuideSearchPublished(t *testing.T) {
	ctx := t.Context()
	repo := NewGuideRepository(integrationDB)
	r := gin.New()
	h := &handler.Handlers{Guides: handler.NewGuideHandler(repo)}
	next := func(c *gin.Context) { c.Next() }
	routes.RegisterUserRoutes(r.Group("/api/v1"), h, next, next, nil, nil, next)
	search := func(q string, status int) []map[string]string {
		t.Helper()
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/guides/search?q="+url.QueryEscape(q), nil))
		require.Equal(t, status, w.Code, w.Body.String())
		if status != 200 {
			return nil
		}
		var envelope struct {
			Code    int                 `json:"code"`
			Message string              `json:"message"`
			Data    []map[string]string `json:"data"`
		}
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &envelope))
		require.Zero(t, envelope.Code)
		require.Equal(t, "success", envelope.Message)
		require.NotNil(t, envelope.Data)
		return envelope.Data
	}
	for _, invalid := range []string{"　 ", strings.Repeat("界", 81), "\x00", "\xff"} {
		search(invalid, 400)
	}
	require.Empty(t, search(strings.Repeat("界", 80), 200))
	const literal = `%_\.*[x]'`
	const passage = "钥匙 ÉCOLE " + literal
	create := func(f service.GuideFields) service.GuideDraft {
		t.Helper()
		d, err := repo.Create(ctx, f)
		require.NoError(t, err)
		t.Cleanup(func() { _, err := integrationDB.Exec(`DELETE FROM guides WHERE id=$1`, d.ID); require.NoError(t, err) })
		return d
	}
	publish := func(d service.GuideDraft, live bool) service.GuideDraft {
		t.Helper()
		d, err := repo.SetPublished(ctx, d.ID, d.Revision, live)
		require.NoError(t, err)
		return d
	}
	d := create(service.GuideFields{Title: "Setup", Category: "Help", Content: strings.Repeat("前", 240) + "\n\t`" + passage + "`" + strings.Repeat("后", 240)})
	require.Empty(t, search("钥", 200))
	d = publish(d, true)
	for _, query := range []string{"钥", "école", literal, "%", "_", `\`, ".*"} {
		hits := search(query, 200)
		require.Len(t, hits, 1)
		s := hits[0]["snippet"]
		require.Contains(t, s, passage)
		require.NotContains(t, s, "\n")
		require.LessOrEqual(t, utf8.RuneCountInString(s), 160)
		require.Equal(t, map[string]string{"id": d.ID, "slug": "setup", "title": "Setup", "category": "Help", "snippet": s}, hits[0])
	}
	edited, err := repo.Update(ctx, d.ID, d.Revision, service.GuideFields{Title: "Private", Category: "Secret", Content: "DraftOnly"})
	require.NoError(t, err)
	require.Empty(t, search("private", 200))
	require.Empty(t, search("draftonly", 200))
	require.Equal(t, "Help", search("钥", 200)[0]["category"])
	d = publish(edited, true)
	require.Empty(t, search("钥", 200))
	require.Len(t, search("draftonly", 200), 1)
	publish(d, false)
	require.Empty(t, search("draftonly", 200))
	for i := range 12 {
		publish(create(service.GuideFields{Title: "Other", Content: "查找", SortOrder: int64(i)}), true)
	}
	top := publish(create(service.GuideFields{Title: "查找", Content: "First paragraph", SortOrder: 100}), true)
	hits := search(" 查 ", 200)
	require.Len(t, hits, 12)
	require.Equal(t, top.ID, hits[0]["id"])
	require.Equal(t, "First paragraph", hits[0]["snippet"])
	for _, query := range []string{literal, "%", "_", `\`, ".*"} {
		require.Empty(t, search(query, 200))
	}
	publish(create(service.GuideFields{Title: "Padding", Content: strings.Repeat("\n", 200) + "Text"}), true)
	require.NotEmpty(t, search("padding", 200)[0]["snippet"])
	content := "# 使用 C#\n\n[打开教程](https://example.org/" + strings.Repeat("hidden", 80) + ")\n\n```sh\n# 注释 %_\n```"
	publish(create(service.GuideFields{Title: "Markdown", Content: content}), true)
	for _, query := range []string{"Markdown", "C#", "教程", "注释", "%_"} {
		hits := search(query, 200)
		require.Len(t, hits, 1)
		require.Equal(t, "使用 C# 打开教程 # 注释 %_", hits[0]["snippet"])
	}
}

func TestGuideStableReadableLinks(t *testing.T) {
	ctx := t.Context()
	repo := NewGuideRepository(integrationDB)
	create := func(title string) service.GuideDraft {
		d, err := repo.Create(ctx, service.GuideFields{Title: title, Content: "## Install\n\nPublic instructions"})
		require.NoError(t, err)
		t.Cleanup(func() { _, err := integrationDB.Exec(`DELETE FROM guides WHERE id=$1`, d.ID); require.NoError(t, err) })
		return d
	}
	slug := func(d any) string {
		b, err := json.Marshal(d)
		require.NoError(t, err)
		var fields map[string]any
		require.NoError(t, json.Unmarshal(b, &fields))
		value, _ := fields["slug"].(string)
		return value
	}
	a := create("Claude Code")
	_, err := repo.Published(ctx, "claude-code")
	require.ErrorIs(t, err, service.ErrGuideNotFound)
	a, err = repo.SetPublished(ctx, a.ID, a.Revision, true)
	require.NoError(t, err)
	require.Equal(t, "claude-code", slug(a))
	live, err := repo.Published(ctx, "claude-code")
	require.NoError(t, err)
	require.Equal(t, a.ID, live.ID)
	legacy, err := repo.Published(ctx, a.ID)
	require.NoError(t, err)
	require.Equal(t, live, legacy)
	a, err = repo.Update(ctx, a.ID, a.Revision, service.GuideFields{Title: "Renamed tutorial", Content: "Updated"})
	require.NoError(t, err)
	live, err = repo.Published(ctx, "claude-code")
	require.NoError(t, err)
	require.Equal(t, "Claude Code", live.Title)
	a, err = repo.SetPublished(ctx, a.ID, a.Revision, true)
	require.NoError(t, err)
	require.Equal(t, "claude-code", slug(a))
	live, err = repo.Published(ctx, "claude-code")
	require.NoError(t, err)
	require.Equal(t, "Renamed tutorial", live.Title)
	for _, tc := range []struct{ title, want string }{{"Claude Code", "claude-code-2"}, {"Search", "guide-search"}, {"API 密钥", "api-密钥"}, {"⭐️", "article"}} {
		d := create(tc.title)
		d, err = repo.SetPublished(ctx, d.ID, d.Revision, true)
		require.NoError(t, err)
		require.Equal(t, tc.want, slug(d))
	}
	a, err = repo.SetPublished(ctx, a.ID, a.Revision, false)
	require.NoError(t, err)
	_, err = repo.Published(ctx, "claude-code")
	require.ErrorIs(t, err, service.ErrGuideNotFound)
	a, err = repo.SetPublished(ctx, a.ID, a.Revision, true)
	require.NoError(t, err)
	require.Equal(t, "claude-code", slug(a))
}

func TestGuideSlugMigrationPreservesSnapshots(t *testing.T) {
	tx, err := integrationDB.BeginTx(t.Context(), nil)
	require.NoError(t, err)
	defer tx.Rollback()
	_, err = tx.Exec(`CREATE SCHEMA guide_slug_migration_test; SET LOCAL search_path TO guide_slug_migration_test`)
	require.NoError(t, err)
	original, err := migrations.FS.ReadFile("256_integrated_guides.sql")
	require.NoError(t, err)
	_, err = tx.Exec(string(original))
	require.NoError(t, err)
	_, err = tx.Exec(`INSERT INTO guides (id,title,category,sort_order,content,revision,published_title,published_category,published_sort_order,published_content) VALUES
 ('legacy-one','Private draft title','Draft',20,'Private draft content',9,'Claude Code','Public',1,'Public content'),
 ('legacy-two','Second','',30,'Draft',4,'Claude Code','Public',2,'Other public content'),
 ('private','Private','',0,'Never published',2,NULL,NULL,NULL,NULL)`)
	require.NoError(t, err)
	migration, err := migrations.FS.ReadFile("257_guide_readable_links.sql")
	require.NoError(t, err)
	_, err = tx.Exec(string(migration))
	require.NoError(t, err)
	var slug, draftTitle, draftBody, liveBody string
	var revision int
	require.NoError(t, tx.QueryRow(`SELECT slug,title,content,published_content,revision FROM guides WHERE id='legacy-one'`).Scan(&slug, &draftTitle, &draftBody, &liveBody, &revision))
	require.Equal(t, "claude-code", slug)
	require.Equal(t, "Private draft title", draftTitle)
	require.Equal(t, "Private draft content", draftBody)
	require.Equal(t, "Public content", liveBody)
	require.Equal(t, 9, revision)
	require.NoError(t, tx.QueryRow(`SELECT slug FROM guides WHERE id='legacy-two'`).Scan(&slug))
	require.Equal(t, "claude-code-2", slug)
	var privateSlug *string
	require.NoError(t, tx.QueryRow(`SELECT slug FROM guides WHERE id='private'`).Scan(&privateSlug))
	require.Nil(t, privateSlug)
}

func TestGuideConcurrentSlugAllocation(t *testing.T) {
	repo := NewGuideRepository(integrationDB)
	var drafts []service.GuideDraft
	for range 6 {
		d, err := repo.Create(t.Context(), service.GuideFields{Title: "Same guide", Content: "Live"})
		require.NoError(t, err)
		drafts = append(drafts, d)
		t.Cleanup(func() { _, err := integrationDB.Exec(`DELETE FROM guides WHERE id=$1`, d.ID); require.NoError(t, err) })
	}
	type result struct {
		draft service.GuideDraft
		err   error
	}
	done := make(chan result, len(drafts))
	for _, d := range drafts {
		go func() { p, err := repo.SetPublished(t.Context(), d.ID, d.Revision, true); done <- result{p, err} }()
	}
	seen := map[string]bool{}
	for range drafts {
		got := <-done
		require.NoError(t, got.err)
		require.False(t, seen[got.draft.Slug])
		seen[got.draft.Slug] = true
	}
	require.Equal(t, map[string]bool{"same-guide": true, "same-guide-2": true, "same-guide-3": true, "same-guide-4": true, "same-guide-5": true, "same-guide-6": true}, seen)
}
