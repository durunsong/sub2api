package service

import (
	"context"
	"encoding/json"
	"math/big"
	"regexp"
	"slices"
	"strconv"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
)

const PurchaseUnitKiroCredits = "kiro_credits"

var ErrPurchaseInput = infraerrors.BadRequest("UPSTREAM_PURCHASE_INVALID", "Enter both purchase fields (non-negative CNY and positive integer points), or clear both.")
var purchaseMoneyPattern = regexp.MustCompile(`^[0-9]{1,16}(\.[0-9]{1,2})?$`)
var purchasePointPattern = regexp.MustCompile(`^[0-9]{1,19}$`)

type PurchasePrice struct {
	Paid   string `json:"paid"`
	Points string `json:"points"`
	Unit   string `json:"unit"`
}

func parsePurchase(raw json.RawMessage) (*PurchasePrice, error) {
	var in map[string]*string
	if json.Unmarshal(raw, &in) != nil {
		return nil, ErrPurchaseInput
	}
	paid, hasPaid := in["paid"]
	points, hasPoints := in["points"]
	if !hasPaid || !hasPoints {
		return nil, ErrPurchaseInput
	}
	if paid == nil && points == nil && in["unit"] == nil {
		return nil, nil
	}
	if paid == nil || points == nil || !purchaseMoneyPattern.MatchString(*paid) || !purchasePointPattern.MatchString(*points) {
		return nil, ErrPurchaseInput
	}
	n, err := strconv.ParseInt(*points, 10, 64)
	if err != nil || n <= 0 {
		return nil, ErrPurchaseInput
	}
	p := &PurchasePrice{Paid: *paid, Points: strconv.FormatInt(n, 10)}
	if unit := in["unit"]; unit != nil {
		if *unit != "" && *unit != PurchaseUnitKiroCredits {
			return nil, ErrPurchaseInput
		}
		p.Unit = *unit
	}
	return p, nil
}
func (p *PurchasePrice) ratio() *big.Rat {
	paid, _ := new(big.Rat).SetString(p.Paid)
	points, _ := new(big.Rat).SetString(p.Points)
	return paid.Quo(paid, points)
}
func (p *PurchasePrice) UnitPrice() string { return p.ratio().FloatString(4) }

type CostEstimate struct {
	amount         *big.Rat
	Priced         int64 `json:"priced"`
	Unpriced       int64 `json:"unpriced"`
	MissingCredits int64 `json:"missing_credits"`
}

func (c CostEstimate) MarshalJSON() ([]byte, error) {
	type Counts CostEstimate
	var amount, plot *string
	if c.amount != nil {
		a := c.amount.FloatString(2)
		p := c.amount.FloatString(10)
		amount = &a
		plot = &p
	}
	return json.Marshal(struct {
		Amount *string `json:"amount"`
		Plot   *string `json:"plot"`
		Counts
	}{amount, plot, Counts(c)})
}
func (c *CostEstimate) add(b CostEstimate) {
	c.Priced += b.Priced
	c.Unpriced += b.Unpriced
	c.MissingCredits += b.MissingCredits
	if b.amount != nil {
		if c.amount == nil {
			c.amount = new(big.Rat)
		}
		c.amount.Add(c.amount, b.amount)
	}
}
func calculatePurchase(p *PurchasePrice, used string, known, requests int64) CostEstimate {
	if p == nil {
		return CostEstimate{Unpriced: requests}
	}
	if p.Unit != PurchaseUnitKiroCredits || known == 0 {
		return CostEstimate{MissingCredits: requests}
	}
	credits, ok := new(big.Rat).SetString(used)
	if !ok || credits.Sign() <= 0 {
		return CostEstimate{MissingCredits: requests}
	}
	return CostEstimate{amount: credits.Mul(credits, p.ratio()), Priced: known, MissingCredits: requests - known}
}

type PurchasePreview struct {
	SupplierID int64           `json:"supplier_id"`
	Days       int             `json:"days"`
	AccountIDs []int64         `json:"account_ids"`
	Purchase   json.RawMessage `json:"purchase"`
}
type PurchaseQuote struct {
	UnitPrice string       `json:"unit_price"`
	Cost      CostEstimate `json:"cost"`
}

func (s *UpstreamService) Preview(ctx context.Context, in PurchasePreview) (PurchaseQuote, error) {
	f := UpstreamFilter{Days: in.Days, SupplierID: in.SupplierID}
	if err := f.prepare(timezone.Now()); err != nil {
		return PurchaseQuote{}, err
	}
	price, err := parsePurchase(in.Purchase)
	if err != nil {
		return PurchaseQuote{}, err
	}
	slices.Sort(in.AccountIDs)
	in.AccountIDs = slices.Compact(in.AccountIDs)
	if len(in.AccountIDs) == 0 || in.AccountIDs[0] <= 0 {
		return PurchaseQuote{}, ErrSupplierInput
	}
	var quote PurchaseQuote
	if price != nil {
		quote.UnitPrice = price.UnitPrice()
	}
	err = s.repo.PreviewCredits(ctx, f, in.AccountIDs, func(credits string, known, requests int64) {
		quote.Cost = calculatePurchase(price, credits, known, requests)
	})
	return quote, err
}
func (b UsageBucket) cost() CostEstimate {
	return calculatePurchase(b.Purchase, b.Credits, b.CreditLogs, b.Requests)
}
