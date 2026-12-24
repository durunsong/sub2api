package admin

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/adminaccess"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type upstreamStub struct{ service.UpstreamRepository }

func (upstreamStub) Suppliers(context.Context, int64) ([]service.Supplier, error) {
	return []service.Supplier{{ID: 7, Name: "yf"}}, nil
}
func (upstreamStub) Options(context.Context, string, int64, int, int) ([]service.SupplierAccount, error) {
	return []service.SupplierAccount{{ID: 1, Name: "a", Platform: "kiro"}}, nil
}
func (upstreamStub) Save(context.Context, int64, service.SupplierInput) (int64, error) { return 7, nil }
func (upstreamStub) UsageBuckets(context.Context, service.UpstreamFilter, func(service.UsageBucket)) error {
	return nil
}
func TestUpstreamSupplierAPI(t *testing.T) {
	h := NewUpstreamHandler(service.NewUpstreamService(upstreamStub{}))
	r := gin.New()
	g := r.Group("/api/v1/admin/upstreams")
	g.GET("", h.List)
	g.GET("/usage", h.Usage)
	g.GET("/:id", h.List)
	g.GET("/account-options", h.Options)
	g.POST("", h.Save)
	g.PUT("/:id", h.Save)
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{"GET", "/usage", "", 200}, {"GET", "/usage?supplier_id=0", "", 400}, {"GET", "/usage?days=8", "", 400}, {"GET", "/usage?vendor=bad", "", 400},
		{"GET", "", "", 200}, {"GET", "/7", "", 200}, {"GET", "/account-options", "", 200}, {"POST", "", `{"name":"yf","account_ids":[1]}`, 200}, {"PUT", "/7", `{"version":1,"name":"yf","account_ids":[1]}`, 200}, {"GET", "/0", "", 400}, {"POST", "", `{"name":" "}`, 400},
	} {
		path := "/api/v1/admin/upstreams" + tc.path
		require.False(t, adminaccess.RouteAllowed(adminaccess.Policy{}, tc.method, path))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(tc.method, path, strings.NewReader(tc.body)))
		require.Equal(t, tc.status, w.Code)
		require.NotContains(t, w.Body.String(), "credentials")
		require.NotContains(t, w.Body.String(), "extra")
	}
}
