//go:build integration

package repository

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestUpstreamPurchase(t *testing.T) {
	s, id, ids := upstreamFixture(t)
	ctx := context.Background()
	name := "priced-" + uuid.NewString()
	rows, e := s.Suppliers(ctx, id)
	require.NoError(t, e)
	require.Nil(t, rows[0].Purchase)
	_, e = integrationDB.Exec(`UPDATE accounts SET platform='kiro' WHERE id=$1`, ids[0])
	require.NoError(t, e)
	_, e = integrationDB.Exec(`UPDATE usage_logs SET kiro_credits=2697 WHERE account_id=$1 AND upstream_model='gpt-5.4'`, ids[0])
	require.NoError(t, e)
	// A coincidental positive value on a non-Kiro account must not be priced.
	_, e = integrationDB.Exec(`UPDATE usage_logs SET kiro_credits=4567 WHERE account_id=$1 AND upstream_model='gpt-5.4'`, ids[1])
	require.NoError(t, e)
	f := service.UpstreamFilter{Days: 30, SupplierID: id}
	run := func() string {
		r, e := s.Usage(ctx, f)
		require.NoError(t, e)
		b, e := json.Marshal(r.Total.Cost)
		require.NoError(t, e)
		return string(b)
	}
	in := service.SupplierInput{Name: name, Version: 1, AccountIDs: ids[:3], Purchase: json.RawMessage(`{"paid":"2900","points":"5000","unit":"kiro_credits"}`)}
	_, e = s.Save(ctx, id, in)
	require.NoError(t, e)
	require.Contains(t, run(), `"amount":"1564.26"`)
	require.Contains(t, run(), `"missing_credits":14`)
	in.Version++
	in.Purchase = nil
	_, e = s.Save(ctx, id, in)
	require.NoError(t, e)
	require.Contains(t, run(), `"amount":"1564.26"`)
	in.Version++
	in.AccountIDs = append(append([]int64{}, ids[:3]...), ids[3])
	in.Purchase = json.RawMessage(`{"paid":"2500","points":"5000","unit":"kiro_credits"}`)
	_, e = s.Save(ctx, id, in)
	require.ErrorIs(t, e, service.ErrSupplierConflict)
	require.Contains(t, run(), `"amount":"1564.26"`)
	in.AccountIDs = ids[:3]
	// Force failure on the final SQL statement after version and relationship writes.
	_, e = integrationDB.Exec(`ALTER TABLE upstream_suppliers ADD CONSTRAINT test_reject_purchase CHECK (purchase_paid_cny IS DISTINCT FROM 2500)`)
	require.NoError(t, e)
	t.Cleanup(func() {
		_, _ = integrationDB.Exec(`ALTER TABLE upstream_suppliers DROP CONSTRAINT IF EXISTS test_reject_purchase`)
	})
	in.AccountIDs = ids[:2]
	_, e = s.Save(ctx, id, in)
	require.Error(t, e)
	require.Contains(t, run(), `"amount":"1564.26"`)
	rows, e = s.Suppliers(ctx, id)
	require.NoError(t, e)
	require.Len(t, rows[0].Accounts, 3)
	require.Equal(t, in.Version, rows[0].Version)
	_, e = integrationDB.Exec(`ALTER TABLE upstream_suppliers DROP CONSTRAINT test_reject_purchase`)
	require.NoError(t, e)
	in.AccountIDs = ids[:3]
	_, e = s.Save(ctx, id, in)
	require.NoError(t, e)
	require.Contains(t, run(), `"amount":"1348.50"`)
	p, e := s.Preview(ctx, service.PurchasePreview{Days: 30, SupplierID: id, AccountIDs: ids[:3], Purchase: in.Purchase})
	require.NoError(t, e)
	require.Equal(t, "0.5000", p.UnitPrice)
	in.Version++
	in.Purchase = json.RawMessage(`{"paid":null,"points":null}`)
	_, e = s.Save(ctx, id, in)
	require.NoError(t, e)
	require.Contains(t, run(), `"amount":null`)
	in.Version++
	in.Purchase = json.RawMessage(`{"paid":"0","points":"5000","unit":"kiro_credits"}`)
	_, e = s.Save(ctx, id, in)
	require.NoError(t, e)
	require.Contains(t, run(), `"amount":"0.00"`)
	_, e = s.Preview(ctx, service.PurchasePreview{Days: 30, SupplierID: id, AccountIDs: ids[3:4], Purchase: in.Purchase})
	require.Error(t, e)
}
