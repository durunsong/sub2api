package handler

import (
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type GuideHandler struct{ repo service.GuideRepository }

func NewGuideHandler(repo service.GuideRepository) *GuideHandler { return &GuideHandler{repo: repo} }

func (h *GuideHandler) List(c *gin.Context) {
	data, err := h.repo.ListPublished(c.Request.Context())
	if !response.ErrorFrom(c, err) {
		response.Success(c, data)
	}
}

func (h *GuideHandler) Search(c *gin.Context) {
	query := strings.TrimSpace(c.Query("q"))
	if query == "" || !utf8.ValidString(query) || utf8.RuneCountInString(query) > 80 || strings.ContainsRune(query, 0) {
		response.BadRequest(c, "Expected q to contain 1 to 80 Unicode characters without NUL")
		return
	}
	hits, err := h.repo.SearchPublished(c.Request.Context(), query)
	if !response.ErrorFrom(c, err) {
		response.Success(c, hits)
	}
}

func (h *GuideHandler) Get(c *gin.Context) {
	data, err := h.repo.Published(c.Request.Context(), c.Param("id"))
	if !response.ErrorFrom(c, err) {
		response.Success(c, data)
	}
}

func (h *GuideHandler) ListDrafts(c *gin.Context) {
	data, err := h.repo.ListDrafts(c.Request.Context())
	if !response.ErrorFrom(c, err) {
		response.Success(c, data)
	}
}

type guideWriteRequest struct {
	Title     string  `json:"title" binding:"required"`
	Category  *string `json:"category" binding:"required"`
	SortOrder *int64  `json:"sort_order" binding:"required"`
	Content   *string `json:"content" binding:"required"`
	Revision  int64   `json:"revision"`
}

func bindGuideFields(c *gin.Context) (service.GuideFields, int64, bool) {
	const maxContentBytes = 1 << 20
	// JSON may use a six-byte escape for a single Markdown byte.
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 6*maxContentBytes+8192)
	var req guideWriteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Expected title, category, sort_order and content")
		return service.GuideFields{}, 0, false
	}
	f := service.GuideFields{Title: strings.TrimSpace(req.Title), Category: strings.TrimSpace(*req.Category), SortOrder: *req.SortOrder, Content: *req.Content}
	switch {
	case f.Title == "" || utf8.RuneCountInString(f.Title) > 160:
		response.BadRequest(c, "Title must contain 1 to 160 Unicode characters")
	case utf8.RuneCountInString(f.Category) > 80:
		response.BadRequest(c, "Category must contain at most 80 Unicode characters")
	case len(f.Content) > maxContentBytes:
		response.BadRequest(c, "Markdown must be at most 1048576 UTF-8 bytes")
	case strings.ContainsRune(f.Title, 0) || strings.ContainsRune(f.Category, 0) || strings.ContainsRune(f.Content, 0):
		response.BadRequest(c, "Guide text cannot contain a null character")
	default:
		return f, req.Revision, true
	}
	return service.GuideFields{}, 0, false
}

func (h *GuideHandler) Create(c *gin.Context) {
	f, _, ok := bindGuideFields(c)
	if !ok {
		return
	}
	data, err := h.repo.Create(c.Request.Context(), f)
	if !response.ErrorFrom(c, err) {
		response.Created(c, data)
	}
}

func (h *GuideHandler) Update(c *gin.Context) {
	f, rev, ok := bindGuideFields(c)
	if !ok {
		return
	}
	if rev < 1 {
		response.BadRequest(c, "Expected a positive revision")
		return
	}
	data, err := h.repo.Update(c.Request.Context(), c.Param("id"), rev, f)
	if !response.ErrorFrom(c, err) {
		response.Success(c, data)
	}
}

func (h *GuideHandler) Publish(c *gin.Context)   { h.setPublished(c, true) }
func (h *GuideHandler) Unpublish(c *gin.Context) { h.setPublished(c, false) }
func (h *GuideHandler) setPublished(c *gin.Context, published bool) {
	var req struct {
		Revision int64 `json:"revision" binding:"gt=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Expected a positive revision")
		return
	}
	data, err := h.repo.SetPublished(c.Request.Context(), c.Param("id"), req.Revision, published)
	if !response.ErrorFrom(c, err) {
		response.Success(c, data)
	}
}

func (h *GuideHandler) Delete(c *gin.Context) {
	rev, err := strconv.ParseInt(c.Query("revision"), 10, 64)
	if err != nil || rev < 1 {
		response.BadRequest(c, "Expected a positive revision")
		return
	}
	if !response.ErrorFrom(c, h.repo.Delete(c.Request.Context(), c.Param("id"), rev)) {
		response.Success(c, nil)
	}
}
