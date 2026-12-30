//go:build integration

package repository

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestAnnualReportPostgres(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	repo := newUsageLogRepositoryWithSQL(client, integrationDB)
	u := mustCreateUser(t, client, &service.User{Email: uuid.NewString() + "@example.com"})
	other := mustCreateUser(t, client, &service.User{Email: uuid.NewString() + "@example.com"})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: u.ID})
	account := mustCreateAccount(t, client, &service.Account{Name: uuid.NewString()})
	loc, err := time.LoadLocation("Asia/Shanghai")
	require.NoError(t, err)
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, loc)
	w := service.AnnualWindow{Start: start, End: start.AddDate(1, 0, 0)}
	for _, entry := range []struct {
		at   time.Time
		kind int
	}{{w.End.Add(-time.Hour), 4}, {w.Start, 1}, {w.Start.Add(-time.Second), 1}, {w.End, 1}} {
		_, err = integrationDB.ExecContext(ctx, `INSERT INTO usage_logs(user_id,api_key_id,account_id,model,requested_model,input_tokens,output_tokens,cache_read_tokens,cache_creation_tokens,created_at,request_type) VALUES($1,$2,$3,'internal',' requested ',2,3,4,5,$4,$5)`, u.ID, key.ID, account.ID, entry.at, entry.kind)
		require.NoError(t, err)
	}
	s, err := repo.AnnualState(ctx, other.ID, w)
	require.NoError(t, err)
	require.False(t, s.Available)
	s, err = repo.AnnualState(ctx, u.ID, w)
	require.NoError(t, err)
	require.True(t, s.Available)
	rows, from, err := repo.AnnualRows(ctx, u.ID, w)
	require.NoError(t, err)
	require.True(t, start.Equal(from))
	require.Equal(t, []service.AnnualRow{{Day: "2026-01-01", Model: "requested", Requests: 1, Input: 2, Output: 3, Read: 4, Write: 5}}, rows)
	const n = 8
	var wg sync.WaitGroup
	results := make([]*service.AnnualReport, n)
	errs := make([]error, n)
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results[i], errs[i] = repo.SaveAnnual(ctx, u.ID, "claim", &service.AnnualReport{Days: 1, Preview: true, Until: start.AddDate(0, 5, 0)})
		}()
	}
	wg.Wait()
	winners := 0
	for i, r := range results {
		require.NoError(t, errs[i])
		if r != nil {
			winners++
		}
	}
	require.Equal(t, 1, winners)
	require.NoError(t, repo.RemindAnnual(ctx, u.ID, true))
	s, err = repo.AnnualState(ctx, u.ID, w)
	require.NoError(t, err)
	require.True(t, s.Later)
	require.True(t, s.Shown)
	require.True(t, s.SavedPreview)
	saved, err := repo.SaveAnnual(ctx, u.ID, "open", &service.AnnualReport{Days: 2, Preview: true, Until: w.End.Add(-time.Hour)})
	require.NoError(t, err)
	require.Equal(t, 2, saved.Days)
	require.True(t, saved.Preview)
	stale := &service.AnnualReport{Days: 1, Preview: true, Until: w.End.Add(-2 * time.Hour)}
	saved, err = repo.SaveAnnual(ctx, u.ID, "open", stale)
	require.NoError(t, err)
	require.Equal(t, 2, saved.Days)
	saved, err = repo.SaveAnnual(ctx, u.ID, "open", &service.AnnualReport{Days: 3, Until: w.End})
	require.NoError(t, err)
	require.False(t, saved.Preview)
	for _, late := range []*service.AnnualReport{stale, {Days: 22}, nil} {
		saved, err = repo.SaveAnnual(ctx, u.ID, "open", late)
		require.NoError(t, err)
		require.Equal(t, 3, saved.Days)
	}
	claimed, err := repo.SaveAnnual(ctx, u.ID, "claim", nil)
	require.NoError(t, err)
	require.Nil(t, claimed)
	require.NoError(t, repo.RemindAnnual(ctx, u.ID, true))
	s, err = repo.AnnualState(ctx, u.ID, w)
	require.NoError(t, err)
	require.True(t, s.Viewed)
	require.True(t, s.Saved)
	require.False(t, s.SavedPreview)
	require.False(t, s.Later)
}
