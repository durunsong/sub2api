//go:build integration

package repository

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

var upstreamModels = []string{"gpt-5.4", "gpt-5-mini", "claude-sonnet-4.6", "claude-opus-4.6", "gemini-3-pro"}
var upstreamMatrix = [][]int{{96, 48, 40, 12, 22}, {56, 26, 50, 10, 30}, {16, 28, 24, 2, 22}}

func upstreamFixture(t *testing.T) (*service.UpstreamService, int64, []int64) {
	t.Helper()
	ctx := context.Background()
	client := testEntClient(t)
	store := newUsageLogRepositoryWithSQL(client, integrationDB)
	u := mustCreateUser(t, client, &service.User{Email: uuid.NewString() + "@example.test"})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: u.ID, Key: uuid.NewString(), Name: "test"})
	s := service.NewUpstreamService(NewUpstreamRepository(integrationDB))
	ids := []int64{}
	for _, name := range []string{"YF-01", "YF-02", "YF-03", "YF-01", "outside"} {
		ids = append(ids, upstreamAccount(t, name))
	}
	save := func(accounts []int64) int64 {
		id, e := s.Save(ctx, 0, service.SupplierInput{Name: uuid.NewString(), AccountIDs: accounts})
		require.NoError(t, e)
		return id
	}
	id := save(ids[:3])
	save(ids[3:4])
	start, end := service.UpstreamWindow(time.Now().UTC(), 30)
	add := func(i int, model string, n int, at time.Time) {
		alias := "request-alias"
		l := &service.UsageLog{AccountID: ids[i], UserID: u.ID, APIKeyID: key.ID, RequestID: uuid.NewString(), Model: "response", UpstreamModel: &model, RequestedModel: alias, CreatedAt: at, InputTokens: n}
		if model == " " {
			l.Model = "gemini-3-pro"
		}
		if n == 100 {
			l.OutputTokens = 20
			l.CacheCreationTokens = 30
			l.CacheCreation5mTokens = 30
			l.CacheReadTokens = 50
			v := 1.0
			l.KiroCredits = &v
		}
		ok, err := store.Create(ctx, l)
		require.NoError(t, err)
		require.True(t, ok)
	}
	for i, row := range upstreamMatrix {
		for j, n := range row {
			model := upstreamModels[j]
			if j == 4 {
				model = " "
			}
			add(i, model, n*1000000, start.AddDate(0, 0, i))
		}
	}
	add(0, "gpt-5.4", 1, end)
	add(3, upstreamModels[2], 3, start)
	add(4, upstreamModels[2], 999, start)
	for _, n := range []int{100, 0, 0} {
		add(3, "unknown%model", n, start)
	}
	return s, id, ids
}
func TestUpstreamUsage(t *testing.T) {
	s, id, ids := upstreamFixture(t)
	ctx := context.Background()
	q := service.UpstreamFilter{Days: 30, SupplierID: id}
	get := func() service.UpstreamReport { r, err := s.Usage(ctx, q); require.NoError(t, err); return r }
	r := get()
	require.EqualValues(t, 482000000, r.Total.Tokens)
	require.Len(t, r.Trend, 30)
	require.EqualValues(t, 218000000, r.Trend[0].Tokens)
	require.EqualValues(t, 15, r.Total.Requests)
	for _, v := range r.Vendors {
		require.EqualValues(t, map[string]int{"OpenAI": 270000000, "Anthropic": 138000000, "Google": 74000000}[v.Key], v.Tokens)
	}
	stats, err := newUsageLogRepositoryWithSQL(testEntClient(t), integrationDB).GetModelStatsWithFiltersBySource(ctx, r.Start, r.End, 0, 0, ids[0], 0, nil, nil, nil, usagestats.ModelSourceUpstream)
	require.NoError(t, err)
	var legacy int64
	for _, v := range stats {
		legacy += int64(v.TotalTokens)
	}
	require.EqualValues(t, 218000000, legacy)
	q.Vendor = "Anthropic"
	require.EqualValues(t, 138000000, get().Total.Tokens)
	q.Search = " SONNET "
	require.EqualValues(t, 114000000, get().Total.Tokens)
	q.Vendor = ""
	q.Search = "YF-01"
	require.EqualValues(t, 218000000, get().Total.Tokens)
	q.SupplierID = 0
	q.Search = "%"
	q.Vendor = "unknown"
	r = get()
	require.EqualValues(t, r.Total.Requests*200, r.Total.Tokens*3)
	require.NotZero(t, r.Total.Requests)
	q.SupplierID = 99999999
	require.Empty(t, get().Rows)
	q.Days = 3
	_, err = s.Usage(ctx, q)
	require.Error(t, err)
	for _, count := range []int{1, 3} {
		var plan string
		err = integrationDB.QueryRowContext(ctx, `EXPLAIN (ANALYZE,FORMAT JSON) `+upstreamUsageSQL(), r.Start, r.End, id, false, "UTC", map[int]string{1: "YF-01", 3: ""}[count], 0, "").Scan(&plan)
		require.NoError(t, err)
		t.Logf("%d accounts: %s", count, plan)
	}
}
