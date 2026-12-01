package routes

import (
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestGuidesRequireUserOrAdminAuth(t *testing.T) {
	r := gin.New()
	h := &handler.Handlers{Admin: &handler.AdminHandlers{}}
	v1 := r.Group("/api/v1")
	next := func(c *gin.Context) { c.Next() }
	RegisterUserRoutes(v1, h, func(c *gin.Context) { c.AbortWithStatus(401) }, middleware.AuditLogMiddleware(next), nil, nil, next)
	RegisterAdminRoutes(v1, h, func(c *gin.Context) { c.AbortWithStatus(403) }, middleware.AuditLogMiddleware(next), middleware.StepUpAuthMiddleware(next), nil, nil)
	for _, tc := range []struct {
		method, path string
		status       int
	}{
		{"GET", "/guides", 401}, {"GET", "/guides/id", 401}, {"GET", "/guides/search?q=x", 401},
		{"GET", "/admin/guides", 403}, {"POST", "/admin/guides", 403}, {"PUT", "/admin/guides/id", 403}, {"POST", "/admin/guides/id/publish", 403}, {"POST", "/admin/guides/id/unpublish", 403}, {"DELETE", "/admin/guides/id?revision=1", 403},
	} {
		t.Run(tc.method+tc.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest(tc.method, "/api/v1"+tc.path, nil))
			require.Equal(t, tc.status, w.Code)
		})
	}
}
