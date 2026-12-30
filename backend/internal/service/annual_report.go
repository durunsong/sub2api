package service

import (
	"context"
	"errors"
	"sort"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
)

// The campaign is server-selected. Neither user IDs nor years come from the request body.
const AnnualReportYear = 2026

type AnnualWindow struct {
	Start, End, Now time.Time
	Preview         bool
}

func annualWindow(now time.Time) AnnualWindow {
	start := time.Date(AnnualReportYear, 1, 1, 0, 0, 0, 0, now.Location())
	end := start.AddDate(1, 0, 0)
	w := AnnualWindow{Start: start, End: end, Now: now}
	if now.Before(end) {
		w.End = now
		w.Preview = true
	}
	return w
}

type AnnualState struct {
	Registered                      time.Time
	Available, Shown, Viewed, Later bool
	Saved, SavedPreview             bool
}

type AnnualStatus struct {
	Available bool `json:"available"`
	New       bool `json:"new"`
	Invite    bool `json:"invite"`
	Banner    bool `json:"banner"`
}

func (s AnnualState) status(w AnnualWindow) AnnualStatus {
	fresh := s.Available && !s.Viewed
	return AnnualStatus{
		Available: s.Available, New: fresh,
		Invite: fresh && !s.Shown && w.Now.Sub(s.Registered) > 72*time.Hour,
		Banner: fresh && s.Later,
	}
}

type AnnualRow struct {
	Day, Model                           string
	Requests, Input, Output, Read, Write int64
}

type AnnualMonth struct {
	Days     int   `json:"days"`
	Requests int64 `json:"requests"`
	Retained bool  `json:"retained"`
}

type AnnualModel struct {
	Name     string `json:"name"`
	Requests int64  `json:"requests"`
}

type AnnualReport struct {
	Year       int             `json:"year"`
	Preview    bool            `json:"preview"`
	From       time.Time       `json:"from"`
	Until      time.Time       `json:"until"`
	Days       int             `json:"days"`
	MemberDays int             `json:"member_days,omitempty"`
	Streak     int             `json:"streak"`
	Requests   int64           `json:"requests"`
	Months     [12]AnnualMonth `json:"months"`
	Tokens     [4]int64        `json:"tokens"` // input, output, cache read, cache creation
	ModelCount int             `json:"model_count"`
	Models     []AnnualModel   `json:"models"`
}

// Rows are ordered by local calendar date, then folded without retaining per-day detail.
func aggregateAnnual(w AnnualWindow, rows []AnnualRow) (*AnnualReport, error) {
	r := &AnnualReport{Year: AnnualReportYear, Preview: w.Preview, From: w.Start, Until: w.End}
	for i := range r.Months {
		r.Months[i].Retained = time.Date(r.Year, time.Month(i+2), 1, 0, 0, 0, 0, w.Start.Location()).After(w.Start)
	}
	counts := make(map[string]int64)
	var prev time.Time
	streak := 0
	for _, row := range rows {
		day, err := time.Parse(time.DateOnly, row.Day)
		if err != nil {
			return nil, err
		}
		month := &r.Months[day.Month()-1]
		if !day.Equal(prev) {
			if !prev.AddDate(0, 0, 1).Equal(day) {
				streak = 0
			}
			streak++
			r.Streak = max(r.Streak, streak)
			month.Days++
			r.Days++
			prev = day
		}
		month.Requests += row.Requests
		r.Requests += row.Requests
		r.Tokens[0] += row.Input
		r.Tokens[1] += row.Output
		r.Tokens[2] += row.Read
		r.Tokens[3] += row.Write
		counts[row.Model] += row.Requests
	}
	for name, n := range counts {
		r.Models = append(r.Models, AnnualModel{Name: name, Requests: n})
	}
	sort.Slice(r.Models, func(i, j int) bool {
		a, b := r.Models[i], r.Models[j]
		if a.Requests == b.Requests {
			return a.Name < b.Name
		}
		return a.Requests > b.Requests
	})
	r.ModelCount = len(r.Models)
	r.Models = r.Models[:min(3, len(r.Models))]
	return r, nil
}

type annualRepository interface {
	AnnualState(context.Context, int64, AnnualWindow) (AnnualState, error)
	AnnualRows(context.Context, int64, AnnualWindow) ([]AnnualRow, time.Time, error)
	SaveAnnual(context.Context, int64, string, *AnnualReport) (*AnnualReport, error)
	RemindAnnual(context.Context, int64, bool) error
}

type AnnualResult struct {
	AnnualStatus
	Report *AnnualReport `json:"report,omitempty"`
}

func (s *UsageService) Annual(ctx context.Context, id int64, action string) (AnnualResult, error) {
	repo, ok := s.usageRepo.(annualRepository)
	if !ok {
		return AnnualResult{}, errors.New("annual repository unavailable")
	}
	return runAnnual(ctx, repo, id, action, annualWindow(timezone.Now()))
}

func runAnnual(ctx context.Context, repo annualRepository, id int64, action string, w AnnualWindow) (AnnualResult, error) {
	var result AnnualResult
	switch action {
	case "status", "open", "claim", "later", "dismiss":
	default:
		return result, infraerrors.BadRequest("INVALID_REPORT_ACTION", "Unknown report action")
	}
	state, err := repo.AnnualState(ctx, id, w)
	if err != nil {
		return result, err
	}
	result.AnnualStatus = state.status(w)
	if !result.Available || action == "status" {
		return result, nil
	}
	if action == "later" || action == "dismiss" {
		if state.Shown && result.New {
			err = repo.RemindAnnual(ctx, id, action == "later")
			if err != nil {
				return result, err
			}
			state, err = repo.AnnualState(ctx, id, w)
			result.AnnualStatus = state.status(w)
		}
		return result, err
	}
	if action == "claim" && !result.Invite {
		return result, nil
	}
	var report *AnnualReport
	if !state.Saved || state.SavedPreview {
		rows, from, err := repo.AnnualRows(ctx, id, w)
		if err != nil {
			return result, err
		}
		if len(rows) > 0 {
			w.Start = from
			report, err = aggregateAnnual(w, rows)
			if err != nil {
				return result, err
			}
		} else if !state.Saved {
			return AnnualResult{}, nil
		}
		// If cleanup removed all rows, keep the last dated preview rather than inventing totals.
	}
	report, err = repo.SaveAnnual(ctx, id, action, report)
	if err != nil {
		return result, err
	}
	if action == "claim" && report == nil {
		// A competing client has already claimed or viewed the report.
		state, err = repo.AnnualState(ctx, id, w)
		result.AnnualStatus = state.status(w)
		return result, err
	}
	result.Invite = false
	if action == "open" {
		result.New = false
		result.Banner = false
	}
	// Derive membership after loading the snapshot so old reports need no backfill.
	report.MemberDays = report.memberDays(state.Registered, w.Now.Location())
	result.Report = report
	return result, nil
}

func (r *AnnualReport) memberDays(registered time.Time, site *time.Location) int {
	if registered.IsZero() || r.Until.IsZero() || registered.After(r.Until) {
		return 0
	}
	// Compare local dates on a UTC calendar; a site day may last 23 or 25 hours.
	date := func(t time.Time) time.Time {
		y, m, d := t.In(site).Date()
		return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	}
	last := r.Until
	if !r.Preview {
		last = last.Add(-time.Nanosecond) // Final reports end at exclusive next-year midnight.
	}
	return int(date(last).Sub(date(registered))/(24*time.Hour)) + 1
}
