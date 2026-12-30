package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestAnnualReportWindow(t *testing.T) {
	loc := time.FixedZone("site", 8*3600)
	for _, tc := range []struct{ date, phase string }{{"2026-12-29", ""}, {"2026-12-30", "preview"}, {"2026-12-31", "preview"}, {"2027-01-01", "invite"}, {"2027-01-15", "invite"}, {"2027-01-16", "archive"}} {
		now, err := time.ParseInLocation(time.DateOnly, tc.date, loc)
		require.NoError(t, err)
		w := annualWindow(now)
		require.Equal(t, tc.phase, w.Phase)
		s := AnnualState{Available: true, Registered: now.Add(-72 * time.Hour)}
		require.False(t, s.status(w).Invite)
		s.Registered = s.Registered.Add(-time.Second)
		require.Equal(t, tc.phase == "invite", s.status(w).Invite)
		s.Shown = true
		s.Later = true
		require.False(t, s.status(w).Invite)
		require.Equal(t, tc.phase == "invite", s.status(w).Banner)
		s.Viewed = true
		require.False(t, s.status(w).New)
		require.False(t, s.status(w).Banner)
		s = AnnualState{}
		require.False(t, s.status(w).Invite)
	}
}

func TestAnnualReportAggregate(t *testing.T) {
	w := annualWindow(time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC))
	rows := []AnnualRow{
		{Day: "2026-01-31", Model: "B", Requests: 2, Input: 10},
		{Day: "2026-01-31", Model: "A", Requests: 2, Read: 3},
		{Day: "2026-02-01", Model: "C", Requests: 1, Write: 5},
		{Day: "2026-02-03", Model: "D", Requests: 1, Output: 7},
	}
	r, err := aggregateAnnual(w, rows)
	require.NoError(t, err)
	require.Equal(t, 3, r.Days)
	require.Equal(t, 2, r.Streak)
	require.Equal(t, 1, r.Months[0].Days)
	require.EqualValues(t, 4, r.Months[0].Requests)
	require.EqualValues(t, 6, r.Requests)
	require.Equal(t, [4]int64{10, 7, 3, 5}, r.Tokens)
	require.Equal(t, 4, r.ModelCount)
	require.Len(t, r.Models, 3)
	require.Equal(t, "A", r.Models[0].Name)
}

type annualFake struct {
	annualRepository
	state AnnualState
	rows  int
}

func (f *annualFake) AnnualState(context.Context, int64, AnnualWindow) (AnnualState, error) {
	return f.state, nil
}

func (f *annualFake) AnnualRows(_ context.Context, _ int64, w AnnualWindow) ([]AnnualRow, time.Time, error) {
	f.rows++
	return []AnnualRow{{Day: "2026-12-12", Model: "one", Requests: 1}}, w.Start.AddDate(0, 10, 0), nil
}

func TestAnnualReportPreviewAndEligibility(t *testing.T) {
	ctx := context.Background()
	w := annualWindow(time.Date(2026, 12, 30, 8, 0, 0, 0, time.UTC))
	f := &annualFake{state: AnnualState{Available: true}}
	for _, action := range []string{"status", "claim", "later", "dismiss"} {
		result, err := runAnnual(ctx, f, 1, action, w)
		require.NoError(t, err)
		require.Nil(t, result.Report)
		require.False(t, result.New)
	}
	require.Zero(t, f.rows)
	result, err := runAnnual(ctx, f, 1, "open", w)
	require.NoError(t, err)
	require.True(t, result.Report.Preview)
	require.False(t, result.Report.Months[9].Retained)
	require.True(t, result.Report.Months[10].Retained)
	require.Equal(t, [4]int64{}, result.Report.Tokens)
	w = annualWindow(w.Now.AddDate(0, 0, 3))
	f.state.Registered = w.Now.Add(-72 * time.Hour)
	result, err = runAnnual(ctx, f, 1, "claim", w)
	require.NoError(t, err)
	require.Nil(t, result.Report)
	f.state.Available = false
	result, err = runAnnual(ctx, f, 1, "open", w)
	require.NoError(t, err)
	require.Nil(t, result.Report)
	require.Equal(t, 1, f.rows)
	_, err = runAnnual(ctx, f, 1, "invalid", w)
	require.Error(t, err)
}
