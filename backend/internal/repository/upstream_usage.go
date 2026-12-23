package repository

import (
	"context"
	"database/sql"
	"fmt"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// One statement, one snapshot. Aggregate in PostgreSQL before streaming to the report.
func upstreamUsageSQL() string {
	model := resolveModelDimensionExpressionWithAlias(usagestats.ModelSourceUpstream, "u")
	return `SELECT s.id,s.name,a.id,a.name,` + model + ` AS outbound,
 CASE WHEN $4 THEN floor(extract(epoch FROM (u.created_at-$1::timestamptz))/3600)::int
 ELSE (u.created_at AT TIME ZONE $5)::date - ($1::timestamptz AT TIME ZONE $5)::date END AS bucket,
 count(*),sum(u.input_tokens),sum(u.output_tokens),sum(u.cache_creation_tokens),sum(u.cache_read_tokens),s.purchase_paid_cny::text,s.purchase_points::text,s.purchase_unit,` + creditAggregates + `
 FROM usage_logs u JOIN accounts a ON a.id=u.account_id AND a.deleted_at IS NULL
 JOIN upstream_supplier_accounts m ON m.account_id=a.id JOIN upstream_suppliers s ON s.id=m.supplier_id
 WHERE u.created_at >= $1 AND u.created_at < $2 AND ($3::bigint=0 OR s.id=$3)
 AND ($6::text='' OR strpos(lower(a.name),lower($6))>0 OR strpos(lower(` + model + `),lower($6))>0)
 AND ($7::bigint=0 OR a.id=$7) AND ($8::text='' OR ` + model + `=$8)
 GROUP BY s.id,3,4,5,6`
}
func (r *upstreamRepository) UsageBuckets(ctx context.Context, f service.UpstreamFilter, visit func(service.UsageBucket)) error {
	rows, err := r.db.QueryContext(ctx, upstreamUsageSQL(), f.Start, f.End, f.SupplierID, f.Days == 1, f.Start.Location().String(), f.Search, f.ParentAccount, f.ParentModel)
	if err != nil {
		return err
	}
	defer rows.Close()
	limit := f.Days
	if limit == 1 {
		limit = int((f.End.Sub(f.Start) - 1).Hours()) + 1
	}
	for rows.Next() {
		var b service.UsageBucket
		var paid, points, unit sql.NullString
		if err = rows.Scan(&b.SupplierID, &b.Supplier, &b.AccountID, &b.Account, &b.Model, &b.Bucket, &b.Requests, &b.Input, &b.Output, &b.Write, &b.Read, &paid, &points, &unit, &b.Credits, &b.CreditLogs); err != nil {
			return err
		}
		if b.Bucket < 0 || b.Bucket >= limit {
			return fmt.Errorf("unexpected upstream bucket %d", b.Bucket)
		}
		b.Purchase = purchaseColumns(paid, points, unit)
		visit(b)
	}
	return rows.Err()
}
