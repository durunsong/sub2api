package admin

import (
	"context"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type subscriptionListFilterRepo struct {
	service.UserSubscriptionRepository
	tokenQuotaOnly bool
}

func (r *subscriptionListFilterRepo) List(_ context.Context, _ pagination.PaginationParams, _, _ *int64, _, _, _, _ string, tokenQuotaOnly bool) ([]service.UserSubscription, *pagination.PaginationResult, error) {
	r.tokenQuotaOnly = tokenQuotaOnly
	return nil, &pagination.PaginationResult{Page: 1, PageSize: 20}, nil
}

func TestAdminSubscriptionListTokenQuotaFilterIsOptIn(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name       string
		query      string
		wantFilter bool
	}{
		{name: "omitted by default"},
		{name: "enabled", query: "?token_quota_only=true", wantFilter: true},
		{name: "explicitly disabled", query: "?token_quota_only=false"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &subscriptionListFilterRepo{}
			svc := service.NewSubscriptionService(nil, repo, nil, nil, nil)
			recorder := httptest.NewRecorder()
			ctx, _ := gin.CreateTestContext(recorder)
			ctx.Request = httptest.NewRequest("GET", "/api/v1/admin/subscriptions"+tc.query, nil)

			NewSubscriptionHandler(svc).List(ctx)

			require.True(t, repo.tokenQuotaOnly == tc.wantFilter)
			require.Equal(t, 200, recorder.Code)
		})
	}
}
