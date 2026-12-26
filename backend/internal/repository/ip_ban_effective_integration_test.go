//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestIPBanEffectiveFilter(t *testing.T) {
	ctx := context.Background()
	repo := NewIPBanRepository(integrationDB)
	past, future := time.Now().Add(-time.Hour), time.Now().Add(time.Hour)
	for i, exp := range []*time.Time{nil, &past, &future, nil} {
		ban := &service.IPBan{Pattern: []string{"192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4"}[i], RuleType: "ip", Source: "manual", Status: "active", Reason: t.Name(), ExpiresAt: exp}
		if i == 3 {
			ban.Status = "inactive"
		}
		require.NoError(t, repo.Create(ctx, ban))
		t.Cleanup(func() { require.NoError(t, repo.Delete(ctx, ban.ID)) })
	}
	for status, total := range map[string]int64{"effective": 2, "active": 3, "inactive": 1, "": 4} {
		rows, page, err := repo.List(ctx, pagination.PaginationParams{Page: 1, PageSize: 1}, service.IPBanListFilters{Status: status, Search: t.Name(), RuleType: "ip"})
		require.NoError(t, err)
		require.EqualValues(t, total, page.Total, status)
		require.Len(t, rows, 1)
	}
}
