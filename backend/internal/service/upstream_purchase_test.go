package service

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestUpstreamPurchaseExact(t *testing.T) {
	for _, x := range []struct{ paid, points, used, unitPrice, amount string }{
		{"2900", "5000", "2697", "0.5800", "1564.26"}, {"2500", "5000", "2697", "0.5000", "1348.50"},
		{"1", "3", "300", "0.3333", "100.00"}, {"0.01", "2", "1", "0.0050", "0.01"},
		{"0", "5000", "2697", "0.0000", "0.00"}, {"9999999999999999.99", "1", "9999999999999999", "9999999999999999.9900", "99999999999999989900000000000000.01"},
	} {
		p, e := parsePurchase(json.RawMessage(`{"paid":"` + x.paid + `","points":"` + x.points + `","unit":"kiro_credits"}`))
		require.NoError(t, e)
		c := calculatePurchase(p, x.used, 1, 2)
		require.Equal(t, x.unitPrice, p.UnitPrice())
		require.Equal(t, x.amount, c.amount.FloatString(2))
		require.EqualValues(t, 1, c.MissingCredits)
	}
	for _, raw := range []string{`null`, `{}`, `{"paid":null}`, `{"paid":"-1","points":"1"}`, `{"paid":"0.001","points":"1"}`, `{"paid":"1","points":"0"}`, `{"paid":"1","points":"1.1"}`, `{"paid":"1","points":"9223372036854775808"}`, `{"paid":"1","points":"3","unit":"arbitrary"}`} {
		_, e := parsePurchase(json.RawMessage(raw))
		require.Error(t, e, raw)
	}
	c := calculatePurchase(&PurchasePrice{Paid: "1", Points: "10"}, "2697", 1, 1)
	require.Nil(t, c.amount)
	require.EqualValues(t, 1, c.MissingCredits)
	c = calculatePurchase(nil, "2697", 1, 1)
	require.Nil(t, c.amount)
	require.EqualValues(t, 1, c.Unpriced)
	var total CostEstimate
	total.add(calculatePurchase(&PurchasePrice{Paid: "0.01", Points: "2", Unit: "kiro_credits"}, "1", 1, 1))
	total.add(calculatePurchase(&PurchasePrice{Paid: "0.01", Points: "2", Unit: "kiro_credits"}, "1", 1, 1))
	require.Equal(t, "0.01", total.amount.FloatString(2))
}

func TestUpstreamPurchaseSortUsesExactAmountAndLeavesUnknownLast(t *testing.T) {
	p := &PurchasePrice{Paid: "0.01", Points: "100", Unit: PurchaseUnitKiroCredits}
	rows := []UpstreamRow{{Key: "a"}, {Key: "b"}, {Key: "c"}}
	rows[0].Cost = calculatePurchase(p, "1", 1, 1)
	rows[1].Cost = calculatePurchase(p, "2", 1, 1)
	require.Equal(t, rows[0].Cost.amount.FloatString(2), rows[1].Cost.amount.FloatString(2))
	(UpstreamFilter{Sort: "cost", Direction: "desc"}).sortRows(rows)
	require.Equal(t, "b", rows[0].Key)
	require.Equal(t, "c", rows[2].Key)
	(UpstreamFilter{Sort: "cost", Direction: "asc"}).sortRows(rows)
	require.Equal(t, "a", rows[0].Key)
	require.Equal(t, "c", rows[2].Key)
}
