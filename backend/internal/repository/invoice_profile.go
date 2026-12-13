package repository

import (
	"context"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

var _ service.InvoiceRepository = (*userRepository)(nil)

func (r *userRepository) GetInvoiceProfile(ctx context.Context, userID int64) (*service.InvoiceProfile, error) {
	rows, err := r.sql.QueryContext(ctx, `SELECT u.email, COALESCE(i.version,0),
 COALESCE(i.account_name,''), COALESCE(i.bank_name,''), COALESCE(i.bank_account,''),
 COALESCE(i.credit_code,''), COALESCE(i.bank_address,''), COALESCE(i.company_address,''), COALESCE(i.phone,'')
 FROM users u LEFT JOIN user_invoice_profiles i ON i.user_id=u.id
 WHERE u.id=$1 AND u.deleted_at IS NULL`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return nil, err
		}
		return nil, service.ErrUserNotFound
	}
	p := &service.InvoiceProfile{UserID: userID}
	if err := rows.Scan(&p.Account, &p.Version, &p.AccountName, &p.BankName, &p.BankAccount, &p.CreditCode, &p.BankAddress, &p.CompanyAddress, &p.Phone); err != nil {
		return nil, err
	}
	return p, rows.Err()
}

func (r *userRepository) SaveInvoiceProfile(ctx context.Context, userID, version int64, f service.InvoiceFields) error {
	args := []any{f.AccountName, f.BankName, f.BankAccount, f.CreditCode, f.BankAddress, f.CompanyAddress, f.Phone, userID}
	query := `INSERT INTO user_invoice_profiles
 (account_name,bank_name,bank_account,credit_code,bank_address,company_address,phone,user_id)
 SELECT $1,$2,$3,$4,$5,$6,$7,id FROM users WHERE id=$8 AND deleted_at IS NULL
 ON CONFLICT (user_id) DO NOTHING`
	if version != 0 {
		query = `UPDATE user_invoice_profiles SET account_name=$1, bank_name=$2, bank_account=$3,
 credit_code=$4, bank_address=$5, company_address=$6, phone=$7,
 updated_at=CURRENT_TIMESTAMP, version=version+1
 WHERE user_id=$8 AND version=$9 AND EXISTS (SELECT 1 FROM users WHERE id=$8 AND deleted_at IS NULL)`
		args = append(args, version)
	}
	result, err := r.sql.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return service.ErrInvoiceConflict
	}
	return nil
}
