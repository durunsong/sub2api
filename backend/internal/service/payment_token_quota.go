package service

import (
	"encoding/json"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/shopspring/decimal"
	"strconv"
)

// Snapshot pack size at checkout so configuration edits cannot change a paid order.
func paymentOrderTokenQuotaAmount(order *dbent.PaymentOrder) int64 {
	if order == nil {
		return 0
	}
	switch amount := order.ProviderSnapshot["subscription_token_quota_total"].(type) {
	case int64:
		if amount > 0 && amount <= 1e12 {
			return amount
		}
	case int:
		if amount > 0 && amount <= 1e12 {
			return int64(amount)
		}
	case float64:
		if amount > 0 && amount <= 1e12 && amount == float64(int64(amount)) {
			return int64(amount)
		}
	case json.Number:
		value, err := strconv.ParseInt(string(amount), 10, 64)
		if err == nil && value > 0 && value <= 1e12 {
			return value
		}
	}
	return 0
}

func tokenQuotaRefundAmount(total, used, grant decimal.Decimal, force bool) (decimal.Decimal, bool) {
	remaining := decimal.Max(decimal.Zero, total.Sub(used))
	if remaining.LessThan(grant) && !force {
		return decimal.Zero, true
	}
	return decimal.Min(grant, remaining), false
}
