package service

import (
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestPaymentTokenQuotaSnapshot(t *testing.T) {
	require.Zero(t, paymentOrderTokenQuotaAmount(&dbent.PaymentOrder{}))
	require.EqualValues(t, 100000000, paymentOrderTokenQuotaAmount(&dbent.PaymentOrder{ProviderSnapshot: map[string]any{"subscription_token_quota_total": float64(100000000)}}))
	require.Zero(t, paymentOrderTokenQuotaAmount(&dbent.PaymentOrder{ProviderSnapshot: map[string]any{"subscription_token_quota_total": 1.5}}))
}

func TestTokenQuotaRefundAmount(t *testing.T) {
	amount, needsForce := tokenQuotaRefundAmount(decimal.NewFromInt(100), decimal.NewFromInt(80), decimal.NewFromInt(100), false)
	require.True(t, needsForce)
	require.True(t, amount.IsZero())
	amount, needsForce = tokenQuotaRefundAmount(decimal.NewFromInt(100), decimal.NewFromInt(80), decimal.NewFromInt(100), true)
	require.False(t, needsForce)
	require.Equal(t, "20", amount.String())
	amount, needsForce = tokenQuotaRefundAmount(decimal.NewFromInt(200), decimal.NewFromInt(80), decimal.NewFromInt(100), false)
	require.False(t, needsForce)
	require.Equal(t, "100", amount.String())
}

func TestTokenQuotaRefundPreservesFractionalUsage(t *testing.T) {
	total := decimal.RequireFromString("100000000")
	used := decimal.RequireFromString("0.00000102")
	removed, _ := tokenQuotaRefundAmount(total, used, total, true)
	require.True(t, total.Sub(removed).Equal(used))
	require.Equal(t, "99999999.99999898", removed.String())
}
