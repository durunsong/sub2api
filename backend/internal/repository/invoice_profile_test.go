//go:build unit

package repository

import (
	"context"
	"database/sql"
	"os"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func TestInvoiceProfileIsolationAndVersions(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	require.NoError(t, err)
	defer db.Close()
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`CREATE TABLE users(id BIGINT PRIMARY KEY, email TEXT, deleted_at TEXT);
 INSERT INTO users VALUES (1,'first@example.test',NULL),(2,'second@example.test',NULL);`)
	require.NoError(t, err)
	migration, err := os.ReadFile("../../migrations/258_user_invoice_profiles.sql")
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	_, err = db.Exec(`INSERT INTO user_invoice_profiles
        (user_id, account_name, bank_name, bank_account, credit_code, bank_address, company_address, phone, version)
        VALUES (2, 'Owner', 'Branch', '00123', 'ABC', 'Old branch', 'Company St', '012', 4)`)
	require.NoError(t, err)
	migration, err = os.ReadFile("../../migrations/259_remove_invoice_bank_address.sql")
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	repo := newUserRepositoryWithSQL(nil, db)
	ctx := context.Background()
	p, err := repo.GetInvoiceProfile(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, "first@example.test", p.Account)
	require.Zero(t, p.Version)
	fields := service.InvoiceFields{AccountName: "Company", BankAccount: "00012345678901234567890", BankName: "Branch", CreditCode: "AB123", CompanyAddress: "Company St", Phone: "012-345"}
	require.NoError(t, repo.SaveInvoiceProfile(ctx, 1, 0, fields))
	require.ErrorIs(t, repo.SaveInvoiceProfile(ctx, 1, 0, fields), service.ErrInvoiceConflict)
	p, err = repo.GetInvoiceProfile(ctx, 2)
	require.NoError(t, err)
	require.Equal(t, "00123", p.BankAccount)
	require.Equal(t, "Company St", p.CompanyAddress)
	require.EqualValues(t, 4, p.Version)
	_, err = db.Exec(`UPDATE users SET email='new@example.test' WHERE id=1`)
	require.NoError(t, err)
	p, err = repo.GetInvoiceProfile(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, fields, p.InvoiceFields)
	require.Equal(t, "new@example.test", p.Account)
	fields.Phone = "012-999"
	require.NoError(t, repo.SaveInvoiceProfile(ctx, 1, p.Version, fields))
	require.ErrorIs(t, repo.SaveInvoiceProfile(ctx, 1, p.Version, service.InvoiceFields{}), service.ErrInvoiceConflict)
	p, err = repo.GetInvoiceProfile(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, fields, p.InvoiceFields)
	_, err = db.Exec(`UPDATE users SET deleted_at='removed' WHERE id=1`)
	require.NoError(t, err)
	_, err = repo.GetInvoiceProfile(ctx, 1)
	require.ErrorIs(t, err, service.ErrUserNotFound)
	require.Error(t, repo.SaveInvoiceProfile(ctx, 1, p.Version, fields))
	require.Error(t, repo.SaveInvoiceProfile(ctx, 99, 0, fields))
}
