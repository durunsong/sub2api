package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestAnnualReportWindow(t *testing.T) {
	loc := time.FixedZone("site", 8*3600)
	for _, date := range []string{"2026-06-01", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-16", "2027-05-01"} {
		now, err := time.ParseInLocation(time.DateOnly, date, loc)
		require.NoError(t, err)
		w := annualWindow(now)
		end := time.Date(2027, 1, 1, 0, 0, 0, 0, loc)
		if now.Before(end) {
			end = now
		}
		require.Equal(t, end, w.End)
		s := AnnualState{Available: true, Registered: now.Add(-72 * time.Hour)}
		require.False(t, s.status(w).Invite)
		s.Registered = s.Registered.Add(-time.Second)
		require.True(t, s.status(w).Invite, date)
		s.Shown = true
		s.Later = true
		require.False(t, s.status(w).Invite)
		require.True(t, s.status(w).Banner, date)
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
	state   AnnualState
	rows    int
	saved   *AnnualReport
	cleared bool
}

func (f *annualFake) AnnualState(context.Context, int64, AnnualWindow) (AnnualState, error) {
	return f.state, nil
}

func (f *annualFake) AnnualRows(_ context.Context, _ int64, w AnnualWindow) ([]AnnualRow, time.Time, error) {
	f.rows++
	if f.cleared {
		return nil, time.Time{}, nil
	}
	return []AnnualRow{{Day: "2026-12-12", Model: "one", Requests: 1}}, w.Start.AddDate(0, 10, 0), nil
}

func (f *annualFake) SaveAnnual(_ context.Context, _ int64, action string, r *AnnualReport) (*AnnualReport, error) {
	if r != nil {
		f.saved = r
		f.state.Saved = true
		f.state.SavedPreview = r.Preview
	}
	if action == "claim" {
		f.state.Shown = true
	} else {
		f.state.Viewed = true
	}
	return f.saved, nil
}

func TestAnnualReportPreviewAndEligibility(t *testing.T) {
	ctx := context.Background()
	w := annualWindow(time.Date(2026, 12, 30, 8, 0, 0, 0, time.UTC))
	f := &annualFake{state: AnnualState{Available: true}}
	result, err := runAnnual(ctx, f, 1, "status", w)
	require.NoError(t, err)
	require.True(t, result.Invite)
	require.Zero(t, f.rows)
	result, err = runAnnual(ctx, f, 1, "claim", w)
	require.NoError(t, err)
	require.NotNil(t, result.Report)
	require.False(t, result.Invite)
	require.True(t, result.New)
	result, err = runAnnual(ctx, f, 1, "claim", w)
	require.NoError(t, err)
	require.Nil(t, result.Report)
	require.Equal(t, 1, f.rows)
	w = annualWindow(w.Now.Add(time.Hour))
	result, err = runAnnual(ctx, f, 1, "open", w)
	require.NoError(t, err)
	require.False(t, result.New)
	require.True(t, result.Report.Preview)
	require.Equal(t, w.Now, result.Report.Until)
	require.False(t, result.Report.Months[9].Retained)
	require.True(t, result.Report.Months[10].Retained)
	require.Equal(t, [4]int64{}, result.Report.Tokens)
	w = annualWindow(w.Now.AddDate(0, 0, 3))
	result, err = runAnnual(ctx, f, 1, "status", w)
	require.NoError(t, err)
	require.False(t, result.Invite)
	require.False(t, result.New)
	result, err = runAnnual(ctx, f, 1, "open", w)
	require.NoError(t, err)
	require.False(t, result.Report.Preview)
	require.Equal(t, w.End, result.Report.Until)
	_, err = runAnnual(ctx, f, 1, "open", w)
	require.NoError(t, err)
	require.Equal(t, 3, f.rows, "reopening a final report must not aggregate again")
	f = &annualFake{state: AnnualState{Available: true, Registered: w.Now.Add(-72 * time.Hour)}}
	result, err = runAnnual(ctx, f, 1, "claim", w)
	require.NoError(t, err)
	require.Nil(t, result.Report)
	f.state.Available = false
	result, err = runAnnual(ctx, f, 1, "open", w)
	require.NoError(t, err)
	require.Nil(t, result.Report)
	require.Zero(t, f.rows)
	_, err = runAnnual(ctx, f, 1, "invalid", w)
	require.Error(t, err)
}

func TestAnnualReportManualOpenBeforeInvite(t *testing.T) {
	ctx := context.Background()
	w := annualWindow(time.Date(2026, 12, 30, 8, 0, 0, 0, time.UTC))
	f := &annualFake{state: AnnualState{Available: true, Registered: w.Now.Add(-time.Hour)}}
	opened, err := runAnnual(ctx, f, 1, "open", w)
	require.NoError(t, err)
	require.NotNil(t, opened.Report)
	require.False(t, opened.New)
	f.cleared = true
	later := annualWindow(w.Now.AddDate(0, 4, 0))
	status, err := runAnnual(ctx, f, 1, "status", later)
	require.NoError(t, err)
	require.False(t, status.Invite)
	reopened, err := runAnnual(ctx, f, 1, "open", later)
	require.NoError(t, err)
	require.Equal(t, opened.Report, reopened.Report)
	require.True(t, reopened.Report.Preview)
	require.Equal(t, w.Now, reopened.Report.Until)
}

func TestAnnualReportMemberDays(t *testing.T) {
	loc, err := time.LoadLocation("America/New_York")
	require.NoError(t, err)
	for _, tc := range []struct {
		name, registered, now, action string
		want                          int
	}{
		{"registration day", "2026-12-30T05:10:00Z", "2026-12-30T07:00:00Z", "open", 1},
		{"site midnight", "2026-12-30T04:59:00Z", "2026-12-30T05:00:00Z", "open", 2},
		{"spring daylight saving", "2026-03-08T05:00:00Z", "2026-03-09T04:00:00Z", "open", 2},
		{"invitation before retained logs", "2025-12-31T05:00:00Z", "2026-12-30T17:00:00Z", "claim", 365},
		{"final report excludes next year", "2025-12-31T05:00:00Z", "2027-05-01T17:00:00Z", "open", 366},
	} {
		t.Run(tc.name, func(t *testing.T) {
			registered, err := time.Parse(time.RFC3339, tc.registered)
			require.NoError(t, err)
			now, err := time.Parse(time.RFC3339, tc.now)
			require.NoError(t, err)
			w := annualWindow(now.In(loc))
			f := &annualFake{state: AnnualState{Available: true, Registered: registered}}
			if !w.Preview {
				f.state.Saved = true
				f.saved = &AnnualReport{Year: 2026, Until: w.End.UTC(), Days: 1}
			}
			got, err := runAnnual(context.Background(), f, 1, tc.action, w)
			require.NoError(t, err)
			require.NotNil(t, got.Report)
			require.Equal(t, tc.want, got.Report.MemberDays)
			require.Equal(t, 1, got.Report.Days)
		})
	}
}
