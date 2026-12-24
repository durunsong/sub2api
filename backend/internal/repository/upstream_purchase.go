package repository

import (
	"context"
	"database/sql"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

// Kiro gateway usage is the only metered source with confirmed units. Historical NULLs
// are not evidence of free usage; non-Kiro accounts get no credit evidence.
const kiroCreditEvidence = `a.platform='kiro' AND u.kiro_credits > 0 AND u.kiro_credits <> 'NaN'::numeric`
const creditAggregates = `COALESCE(sum(u.kiro_credits) FILTER (WHERE ` + kiroCreditEvidence + `),0)::text,
 count(*) FILTER (WHERE ` + kiroCreditEvidence + `)`

func purchaseColumns(paid, points, unit sql.NullString) *service.PurchasePrice {
	if !paid.Valid || !points.Valid {
		return nil
	}
	return &service.PurchasePrice{Paid: paid.String, Points: points.String, Unit: unit.String}
}
func (r *upstreamRepository) PreviewCredits(ctx context.Context, f service.UpstreamFilter, ids []int64, visit func(string, int64, int64)) error {
	tx, err := r.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	const scope = ` FROM accounts a LEFT JOIN upstream_supplier_accounts m ON m.account_id=a.id`
	const eligible = ` a.deleted_at IS NULL AND a.id=ANY($1::bigint[]) AND (m.supplier_id IS NULL OR m.supplier_id=$2)
 AND ($2::bigint=0 OR EXISTS (SELECT 1 FROM upstream_suppliers WHERE id=$2))`
	var valid int
	args := pq.Array(ids)
	if err = tx.QueryRowContext(ctx, `SELECT count(*)`+scope+` WHERE `+eligible, args, f.SupplierID).Scan(&valid); err != nil {
		return err
	}
	if valid != len(ids) {
		return service.ErrSupplierConflict
	}
	var credits string
	var known, requests int64
	if err = tx.QueryRowContext(ctx, `SELECT `+creditAggregates+`,count(*)`+scope+` JOIN usage_logs u ON u.account_id=a.id WHERE `+eligible+` AND u.created_at >= $3 AND u.created_at < $4`, args, f.SupplierID, f.Start, f.End).Scan(&credits, &known, &requests); err != nil {
		return err
	}
	visit(credits, known, requests)
	return tx.Commit()
}
