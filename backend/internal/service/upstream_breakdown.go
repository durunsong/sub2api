package service

import (
	"cmp"
	"context"
	"slices"
	"strconv"
	"unicode/utf8"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
)

func (f *UpstreamFilter) prepareTable() error {
	if f.Group == "" {
		f.Group = "supplier"
	}
	if f.Sort == "" {
		f.Sort = "tokens"
	}
	if f.Direction == "" {
		f.Direction = "desc"
	}
	if f.Page == 0 {
		f.Page = 1
	}
	if f.Size == 0 {
		f.Size = 25
	}
	if !slices.Contains([]string{"supplier", "account", "model"}, f.Group) || !slices.Contains([]string{"tokens", "requests", "cost"}, f.Sort) || !slices.Contains([]string{"desc", "asc"}, f.Direction) || f.Page < 1 || f.Page > 1000000 || f.Size < 1 || f.Size > 100 {
		return ErrUpstreamFilter
	}
	return nil
}
func (f UpstreamFilter) groupKey(b UsageBucket) (string, string) {
	switch f.Group {
	case "account":
		k := strconv.FormatInt(b.AccountID, 10)
		return k, b.Account + " #" + k
	case "model":
		return b.Model, b.Model
	default:
		return strconv.FormatInt(b.SupplierID, 10), b.Supplier
	}
}
func (f UpstreamFilter) sortRows(rows []UpstreamRow) {
	slices.SortFunc(rows, func(a, b UpstreamRow) int {
		v := cmp.Compare(a.Tokens, b.Tokens)
		if f.Sort == "requests" {
			v = cmp.Compare(a.Requests, b.Requests)
		}
		if f.Sort == "cost" {
			if a.Cost.amount == nil && b.Cost.amount != nil {
				return 1
			}
			if b.Cost.amount == nil && a.Cost.amount != nil {
				return -1
			}
			v = 0
			if a.Cost.amount != nil {
				v = a.Cost.amount.Cmp(b.Cost.amount)
			}
		}
		if f.Direction == "desc" {
			v = -v
		}
		return cmp.Or(v, cmp.Compare(a.Key, b.Key))
	})
}
func pageRows[T any](rows []T, page, size int) []T {
	start := min(len(rows), (page-1)*size)
	return rows[start:min(len(rows), start+size)]
}

type UpstreamCell struct {
	SupplierID int64  `json:"supplier_id"`
	AccountID  int64  `json:"account_id"`
	Supplier   string `json:"supplier"`
	Account    string `json:"account"`
	Model      string `json:"model"`
	UpstreamTotals
}
type UpstreamDetails struct {
	Total    UpstreamTotals `json:"total"`
	Accounts []UpstreamRow  `json:"accounts"`
	Models   []UpstreamRow  `json:"models"`
	Rows     []UpstreamCell `json:"rows"`
	RowCount int            `json:"row_count"`
}

func (s *UpstreamService) Details(ctx context.Context, f UpstreamFilter, parent string) (UpstreamDetails, error) {
	if err := f.prepare(timezone.Now()); err != nil {
		return UpstreamDetails{}, err
	}
	if parent == "" || utf8.RuneCountInString(parent) > 512 {
		return UpstreamDetails{}, ErrUpstreamFilter
	}
	f.ParentModel = parent
	if f.Group != "model" {
		id, err := strconv.ParseInt(parent, 10, 64)
		if err != nil || id <= 0 {
			return UpstreamDetails{}, ErrUpstreamFilter
		}
		if f.Group == "account" {
			f.ParentAccount = id
		} else {
			if f.SupplierID != 0 && f.SupplierID != id {
				return UpstreamDetails{}, ErrUpstreamFilter
			}
			f.SupplierID = id
		}
		f.ParentModel = ""
	}
	cells := map[struct {
		Account int64
		Model   string
	}]*UpstreamCell{}
	accounts, models := upstreamGroups{}, upstreamGroups{}
	var out UpstreamDetails
	err := s.filteredBuckets(ctx, f, func(b UsageBucket, vendor string) {
		k := struct {
			Account int64
			Model   string
		}{b.AccountID, b.Model}
		if cells[k] == nil {
			cells[k] = &UpstreamCell{SupplierID: b.SupplierID, AccountID: b.AccountID, Supplier: b.Supplier, Account: b.Account, Model: b.Model}
		}
		cells[k].add(b)
		out.Total.add(b)
		a := strconv.FormatInt(b.AccountID, 10)
		accounts.add(a, b.Account+" #"+a, b)
		models.add(b.Model, b.Model, b)
	})
	if err != nil {
		return UpstreamDetails{}, err
	}
	if len(cells) == 0 {
		return UpstreamDetails{}, infraerrors.NotFound("UPSTREAM_DETAIL_EMPTY", "No detail matches the current filters. Refresh and try again.")
	}
	rows := make([]UpstreamCell, 0, len(cells))
	for _, c := range cells {
		rows = append(rows, *c)
	}
	slices.SortFunc(rows, func(a, b UpstreamCell) int {
		return cmp.Or(cmp.Compare(a.AccountID, b.AccountID), cmp.Compare(a.Model, b.Model))
	})
	out.RowCount = len(rows)
	out.Rows = pageRows(rows, f.Page, f.Size)
	out.Accounts = accounts.rows()
	out.Models = models.rows()
	return out, nil
}
