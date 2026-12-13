package service

import (
	"context"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

var ErrInvoiceConflict = infraerrors.Conflict("INVOICE_CONFLICT", "Invoice information changed. Reload and try again.")

// InvoiceFields excludes the login email, which is always read from users.
type InvoiceFields struct {
	AccountName    string `json:"account_name"`
	BankName       string `json:"bank_name"`
	BankAccount    string `json:"bank_account"`
	CreditCode     string `json:"credit_code"`
	BankAddress    string `json:"bank_address"`
	CompanyAddress string `json:"company_address"`
	Phone          string `json:"phone"`
}

type InvoiceProfile struct {
	InvoiceFields
	UserID  int64  `json:"user_id"`
	Account string `json:"account"`
	Version int64  `json:"version"`
}

type InvoiceRepository interface {
	GetInvoiceProfile(ctx context.Context, userID int64) (*InvoiceProfile, error)
	SaveInvoiceProfile(ctx context.Context, userID, version int64, fields InvoiceFields) error
}

// Invoice access is separate from the generic User DTO and its caches.
func (s *UserService) InvoiceProfiles() (InvoiceRepository, error) {
	repo, ok := s.userRepo.(InvoiceRepository)
	if !ok {
		return nil, infraerrors.InternalServer("INVOICE_UNAVAILABLE", "Invoice storage unavailable")
	}
	return repo, nil
}
