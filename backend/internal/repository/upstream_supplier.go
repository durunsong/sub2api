package repository

import (
	"context"
	"database/sql"
	"errors"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

type upstreamRepository struct{ db *sql.DB }

func NewUpstreamRepository(db *sql.DB) service.UpstreamRepository { return &upstreamRepository{db} }

func (r *upstreamRepository) Suppliers(ctx context.Context, id int64) ([]service.Supplier, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT s.id,s.name,s.version,a.id,a.name,a.platform,s.purchase_paid_cny::text,s.purchase_points::text,s.purchase_unit
 FROM upstream_suppliers s LEFT JOIN upstream_supplier_accounts m ON m.supplier_id=s.id
 LEFT JOIN accounts a ON a.id=m.account_id AND a.deleted_at IS NULL
 WHERE $1::bigint=0 OR s.id=$1 ORDER BY s.id,a.id`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []service.Supplier{}
	for rows.Next() {
		var s service.Supplier
		var aid sql.NullInt64
		var name, platform, paid, points, unit sql.NullString
		if err = rows.Scan(&s.ID, &s.Name, &s.Version, &aid, &name, &platform, &paid, &points, &unit); err != nil {
			return nil, err
		}
		if len(list) == 0 || list[len(list)-1].ID != s.ID {
			s.Accounts = []service.SupplierAccount{}
			s.Purchase = purchaseColumns(paid, points, unit)
			list = append(list, s)
		}
		if aid.Valid {
			last := &list[len(list)-1]
			last.Accounts = append(last.Accounts, service.SupplierAccount{ID: aid.Int64, Name: name.String, Platform: platform.String})
		}
	}
	return list, rows.Err()
}

// Keep credentials and extra out of the projection, including on the search path.
func (r *upstreamRepository) Options(ctx context.Context, q string, id int64, page, size int) ([]service.SupplierAccount, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT a.id,a.name,a.platform FROM accounts a
 LEFT JOIN upstream_supplier_accounts m ON m.account_id=a.id
 WHERE a.deleted_at IS NULL AND (m.supplier_id IS NULL OR m.supplier_id=$1)
 AND (strpos(lower(a.name),lower($2))>0 OR a.id::text=$2)
 ORDER BY a.id LIMIT $3 OFFSET $4`, id, q, size, (page-1)*size)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []service.SupplierAccount{}
	for rows.Next() {
		var a service.SupplierAccount
		if err = rows.Scan(&a.ID, &a.Name, &a.Platform); err != nil {
			return nil, err
		}
		list = append(list, a)
	}
	return list, rows.Err()
}

func (r *upstreamRepository) Save(ctx context.Context, id int64, in service.SupplierInput) (int64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()
	if id == 0 {
		err = tx.QueryRowContext(ctx, `INSERT INTO upstream_suppliers(name) VALUES($1) ON CONFLICT DO NOTHING RETURNING id`, in.Name).Scan(&id)
	} else {
		err = tx.QueryRowContext(ctx, `UPDATE upstream_suppliers SET name=$1,version=version+1,updated_at=now() WHERE id=$2 AND version=$3 RETURNING id`, in.Name, id, in.Version).Scan(&id)
	}
	var pg *pq.Error
	if errors.Is(err, sql.ErrNoRows) || (errors.As(err, &pg) && pg.Code == "23505") {
		return 0, service.ErrSupplierConflict
	}
	if err != nil {
		return 0, err
	}
	// Lock both old and new members in ID order, then recheck ownership under READ COMMITTED.
	ids := pq.Array(in.AccountIDs)
	var live int
	err = tx.QueryRowContext(ctx, `SELECT count(*) FILTER (WHERE id=ANY($1)) FROM (
 SELECT id FROM accounts WHERE deleted_at IS NULL AND (id=ANY($1::bigint[]) OR id IN
 (SELECT account_id FROM upstream_supplier_accounts WHERE supplier_id=$2)) ORDER BY id FOR UPDATE) locked`, ids, id).Scan(&live)
	if err != nil {
		return 0, err
	}
	if live != len(in.AccountIDs) {
		return 0, service.ErrSupplierInput
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM upstream_supplier_accounts WHERE supplier_id=$1 AND NOT(account_id=ANY($2))`, id, ids); err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO upstream_supplier_accounts(supplier_id,account_id) SELECT $1,unnest($2::bigint[]) ON CONFLICT(account_id) DO NOTHING`, id, ids); err != nil {
		return 0, err
	}
	var members int
	if err = tx.QueryRowContext(ctx, `SELECT count(*) FROM upstream_supplier_accounts WHERE supplier_id=$1`, id).Scan(&members); err != nil {
		return 0, err
	}
	if members != len(in.AccountIDs) {
		return 0, service.ErrSupplierConflict
	}
	if len(in.Purchase) > 0 {
		var paid, points, unit any
		if p := in.Price; p != nil {
			paid, points = p.Paid, p.Points
			if p.Unit != "" {
				unit = p.Unit
			}
		}
		if _, err = tx.ExecContext(ctx, `UPDATE upstream_suppliers SET purchase_paid_cny=$2,purchase_points=$3,purchase_unit=$4 WHERE id=$1`, id, paid, points, unit); err != nil {
			return 0, err
		}
	}
	return id, tx.Commit()
}
