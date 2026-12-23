package service

import (
	"cmp"
	"context"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
)

var ErrUpstreamFilter = infraerrors.BadRequest("UPSTREAM_FILTER", "Invalid upstream filter")

type UpstreamFilter struct {
	Days          int       `form:"days,default=30"`
	SupplierID    int64     `form:"supplier_id"`
	Search        string    `form:"q"`
	Vendor        string    `form:"vendor"`
	Start, End    time.Time `form:"-"`
	Group         string    `form:"group_by"`
	Sort          string    `form:"sort"`
	Direction     string    `form:"direction"`
	Page          int       `form:"page,default=1"`
	Size          int       `form:"page_size,default=25"`
	ParentModel   string    `form:"-"`
	ParentAccount int64     `form:"-"`
}
type UpstreamTotals struct {
	Cost     CostEstimate `json:"cost"`
	Requests int64        `json:"requests"`
	Input    int64        `json:"input"`
	Output   int64        `json:"output"`
	Write    int64        `json:"write"`
	Read     int64        `json:"read"`
	Tokens   int64        `json:"tokens"`
}
type UsageBucket struct {
	Purchase                 *PurchasePrice
	Credits                  string
	CreditLogs               int64
	estimated                CostEstimate
	SupplierID, AccountID    int64
	Supplier, Account, Model string
	Bucket                   int
	UpstreamTotals
}
type UpstreamRow struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	UpstreamTotals
}
type UpstreamReport struct {
	RowCount int            `json:"row_count"`
	Start    time.Time      `json:"start"`
	End      time.Time      `json:"end"`
	Total    UpstreamTotals `json:"total"`
	Trend    []UpstreamRow  `json:"trend"`
	Vendors  []UpstreamRow  `json:"vendors"`
	Rows     []UpstreamRow  `json:"rows"`
}

func UpstreamWindow(now time.Time, days int) (time.Time, time.Time) {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	return today.AddDate(0, 0, 1-days), today.AddDate(0, 0, 1)
}

var vendorPattern = regexp.MustCompile(`(?i)\b(gpt|claude|gemini)\b`)

func upstreamVendor(model string) string {
	match := vendorPattern.FindAllString(model, -1)
	if len(match) != 1 {
		return "unknown"
	}
	switch strings.ToLower(match[0]) {
	case "gpt":
		return "OpenAI"
	case "claude":
		return "Anthropic"
	default:
		return "Google"
	}
}
func (f *UpstreamFilter) prepare(now time.Time) error {
	f.Search = strings.TrimSpace(f.Search)
	if !slices.Contains([]int{1, 7, 14, 30}, f.Days) || f.SupplierID < 0 || utf8.RuneCountInString(f.Search) > 120 || !slices.Contains([]string{"", "OpenAI", "Anthropic", "Google", "unknown"}, f.Vendor) {
		return ErrUpstreamFilter
	}
	f.Start, f.End = UpstreamWindow(now, f.Days)
	return f.prepareTable()
}
func (v *UpstreamTotals) add(b UsageBucket) {
	v.Cost.add(b.estimated)
	v.Requests += b.Requests
	v.Input += b.Input
	v.Output += b.Output
	v.Write += b.Write
	v.Read += b.Read
	v.Tokens = v.Input + v.Output + v.Write + v.Read
}

type upstreamGroups map[string]*UpstreamRow

func (g upstreamGroups) add(key, name string, b UsageBucket) {
	if g[key] == nil {
		g[key] = &UpstreamRow{Key: key, Name: name}
	}
	g[key].add(b)
}
func (g upstreamGroups) rows() []UpstreamRow {
	out := make([]UpstreamRow, 0, len(g))
	for _, r := range g {
		out = append(out, *r)
	}
	slices.SortFunc(out, func(a, b UpstreamRow) int { return cmp.Or(cmp.Compare(b.Tokens, a.Tokens), cmp.Compare(a.Key, b.Key)) })
	return out
}
func upstreamTrend(f UpstreamFilter) []UpstreamRow {
	var out []UpstreamRow
	for at := f.Start; at.Before(f.End); {
		next, label := at.AddDate(0, 0, 1), at.Format("01-02")
		if f.Days == 1 {
			next, label = at.Add(time.Hour), at.Format("15:04 -07:00")
		}
		out = append(out, UpstreamRow{Key: at.Format(time.RFC3339), Name: label})
		at = next
	}
	return out
}
func (s *UpstreamService) Usage(ctx context.Context, f UpstreamFilter) (UpstreamReport, error) {
	if err := f.prepare(timezone.Now()); err != nil {
		return UpstreamReport{}, err
	}
	r := UpstreamReport{Start: f.Start, End: f.End, Trend: upstreamTrend(f)}
	vendors, groups := upstreamGroups{}, upstreamGroups{}
	err := s.filteredBuckets(ctx, f, func(b UsageBucket, vendor string) {
		r.Total.add(b)
		r.Trend[b.Bucket].add(b)
		vendors.add(vendor, vendor, b)
		key, name := f.groupKey(b)
		groups.add(key, name, b)
	})
	r.Vendors = vendors.rows()
	rows := groups.rows()
	f.sortRows(rows)
	r.RowCount = len(rows)
	r.Rows = pageRows(rows, f.Page, f.Size)
	return r, err
}

func (s *UpstreamService) filteredBuckets(ctx context.Context, f UpstreamFilter, visit func(UsageBucket, string)) error {
	return s.repo.UsageBuckets(ctx, f, func(b UsageBucket) {
		vendor := upstreamVendor(b.Model)
		if f.Vendor == "" || vendor == f.Vendor {
			b.estimated = b.cost()
			visit(b, vendor)
		}
	})
}
