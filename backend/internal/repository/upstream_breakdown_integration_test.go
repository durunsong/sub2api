//go:build integration

package repository

import (
	"context"
	"strconv"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestUpstreamBreakdown(t *testing.T) {
	s, id, ids := upstreamFixture(t)
	ctx := context.Background()
	f := service.UpstreamFilter{Days: 30, SupplierID: id, Group: "account", Size: 2}
	r, e := s.Usage(ctx, f)
	require.NoError(t, e)
	require.EqualValues(t, 3, r.RowCount)
	require.Len(t, r.Rows, 2)
	require.EqualValues(t, 218000000, r.Rows[0].Tokens)
	f.Page = 2
	r, e = s.Usage(ctx, f)
	require.NoError(t, e)
	require.Len(t, r.Rows, 1)
	require.EqualValues(t, 92000000, r.Rows[0].Tokens)
	require.EqualValues(t, 482000000, r.Total.Tokens)
	f.Group = "supplier"
	f.Page = 1
	f.Size = 100
	m, e := s.Details(ctx, f, strconv.FormatInt(id, 10))
	require.NoError(t, e)
	require.Len(t, m.Rows, 15)
	for _, row := range m.Rows {
		ai := 0
		for ids[ai] != row.AccountID {
			ai++
		}
		j := 0
		for upstreamModels[j] != row.Model {
			j++
		}
		require.EqualValues(t, upstreamMatrix[ai][j]*1000000, row.Tokens)
	}
	require.EqualValues(t, 482000000, m.Total.Tokens)
	require.Len(t, m.Accounts, 3)
	require.Len(t, m.Models, 5)
	f.Size = 2
	block, e := s.Details(ctx, f, strconv.FormatInt(id, 10))
	require.NoError(t, e)
	require.Len(t, block.Rows, 2)
	require.EqualValues(t, 482000000, block.Total.Tokens)
	f.Group = "model"
	f.Size = 100
	f.Vendor = "Anthropic"
	m, e = s.Details(ctx, f, "claude-sonnet-4.6")
	require.NoError(t, e)
	require.Len(t, m.Rows, 3)
	require.EqualValues(t, 114000000, m.Total.Tokens)
	for i, n := range []int{40, 50, 24} {
		require.EqualValues(t, n*1000000, m.Rows[i].Tokens)
	}
	f.Group = "account"
	m, e = s.Details(ctx, f, strconv.FormatInt(ids[0], 10))
	require.NoError(t, e)
	require.EqualValues(t, 52000000, m.Total.Tokens)
	f.Vendor = ""
	m, e = s.Details(ctx, f, strconv.FormatInt(ids[0], 10))
	require.NoError(t, e)
	require.EqualValues(t, 218000000, m.Total.Tokens)
	_, e = s.Details(ctx, f, strconv.FormatInt(ids[3], 10))
	require.Error(t, e)
	f.Group = "model"
	f.SupplierID = 0
	f.Search = "Sonnet"
	m, e = s.Details(ctx, f, "claude-sonnet-4.6")
	require.NoError(t, e)
	require.GreaterOrEqual(t, len(m.Rows), 4)
	require.GreaterOrEqual(t, m.Total.Tokens, int64(114000003))
	f.Search = "unknown%model"
	m, e = s.Details(ctx, f, "unknown%model")
	require.NoError(t, e)
	require.Positive(t, m.Total.Read)
	require.Positive(t, m.Rows[0].SupplierID)
	f.Group = "bad"
	_, e = s.Usage(ctx, f)
	require.Error(t, e)
}
