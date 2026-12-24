package service

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"unicode/utf8"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

var (
	ErrSupplierConflict = infraerrors.Conflict("UPSTREAM_CONFLICT", "Duplicate name, occupied account or stale version. Refresh and check your changes.")
	ErrSupplierInput    = infraerrors.BadRequest("UPSTREAM_INVALID", "Check supplier name and select existing accounts.")
)

type SupplierAccount struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Platform string `json:"platform"`
}
type Supplier struct {
	Purchase *PurchasePrice    `json:"purchase"`
	ID       int64             `json:"id"`
	Name     string            `json:"name"`
	Version  int64             `json:"version"`
	Accounts []SupplierAccount `json:"accounts"`
}
type SupplierInput struct {
	Purchase   json.RawMessage `json:"purchase"`
	Price      *PurchasePrice  `json:"-"`
	Name       string          `json:"name"`
	Version    int64           `json:"version"`
	AccountIDs []int64         `json:"account_ids"`
}
type UpstreamRepository interface {
	PreviewCredits(context.Context, UpstreamFilter, []int64, func(string, int64, int64)) error
	UsageBuckets(context.Context, UpstreamFilter, func(UsageBucket)) error
	Suppliers(context.Context, int64) ([]Supplier, error)
	Options(context.Context, string, int64, int, int) ([]SupplierAccount, error)
	Save(context.Context, int64, SupplierInput) (int64, error)
}
type UpstreamService struct{ repo UpstreamRepository }

func NewUpstreamService(repo UpstreamRepository) *UpstreamService {
	return &UpstreamService{repo: repo}
}
func (s *UpstreamService) Suppliers(ctx context.Context, id int64) ([]Supplier, error) {
	list, err := s.repo.Suppliers(ctx, id)
	if err == nil && id != 0 && len(list) == 0 {
		return nil, infraerrors.NotFound("UPSTREAM_NOT_FOUND", "Supplier not found")
	}
	return list, err
}
func (s *UpstreamService) Options(ctx context.Context, q string, id int64, page, size int) ([]SupplierAccount, error) {
	if id < 0 || page < 1 || page > 1000000 || size < 1 || size > 100 || utf8.RuneCountInString(q) > 120 {
		return nil, ErrSupplierInput
	}
	return s.repo.Options(ctx, strings.TrimSpace(q), id, page, size)
}
func (s *UpstreamService) Save(ctx context.Context, id int64, in SupplierInput) (int64, error) {
	in.Name = strings.TrimSpace(in.Name)
	slices.Sort(in.AccountIDs)
	in.AccountIDs = slices.Compact(in.AccountIDs)
	if in.Name == "" || utf8.RuneCountInString(in.Name) > 120 || len(in.AccountIDs) == 0 || in.AccountIDs[0] <= 0 || id < 0 || (id > 0 && in.Version <= 0) || (id == 0 && in.Version != 0) {
		return 0, ErrSupplierInput
	}
	if len(in.Purchase) > 0 {
		price, err := parsePurchase(in.Purchase)
		if err != nil {
			return 0, err
		}
		in.Price = price
	}
	return s.repo.Save(ctx, id, in)
}
