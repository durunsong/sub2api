package handler

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func (h *UserHandler) MyInvoice(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok || subject.UserID <= 0 {
		response.Unauthorized(c, "User not authenticated")
		return
	}
	h.invoice(c, subject.UserID)
}

// AdminInvoice is registered only under the authenticated admin group.
func (h *UserHandler) AdminInvoice(c *gin.Context) {
	if role, ok := middleware.GetUserRoleFromContext(c); !ok || role != service.RoleAdmin {
		response.Forbidden(c, "Administrator required")
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid user ID")
		return
	}
	h.invoice(c, id)
}

func (h *UserHandler) invoice(c *gin.Context, id int64) {
	c.Header("Cache-Control", "private, no-store")
	c.Request = c.Request.WithContext(ctxkey.WithNoContentPersistence(c.Request.Context()))
	repo, err := h.userService.InvoiceProfiles()
	if response.ErrorFrom(c, err) {
		return
	}
	ctx := c.Request.Context()
	if c.Request.Method == http.MethodGet {
		data, err := repo.GetInvoiceProfile(ctx, id)
		if !response.ErrorFrom(c, err) {
			response.Success(c, data)
		}
		return
	}
	// Require the complete snapshot so a missing key cannot silently erase an existing field.
	var req struct {
		UserID         int64   `json:"user_id"`
		Version        *int64  `json:"version"`
		AccountName    *string `json:"account_name"`
		BankName       *string `json:"bank_name"`
		BankAccount    *string `json:"bank_account"`
		CreditCode     *string `json:"credit_code"`
		BankAddress    *string `json:"bank_address"`
		CompanyAddress *string `json:"company_address"`
		Phone          *string `json:"phone"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10))
	dec.DisallowUnknownFields()
	if dec.Decode(&req) != nil || dec.Decode(new(any)) != io.EOF || req.UserID != id || req.Version == nil || *req.Version < 0 {
		response.BadRequest(c, "Invalid invoice request")
		return
	}
	var f service.InvoiceFields
	for _, field := range []struct {
		src, dst *string
		limit    int
	}{
		{req.AccountName, &f.AccountName, 200}, {req.BankName, &f.BankName, 200}, {req.BankAccount, &f.BankAccount, 80},
		{req.CreditCode, &f.CreditCode, 64}, {req.BankAddress, &f.BankAddress, 300}, {req.CompanyAddress, &f.CompanyAddress, 300}, {req.Phone, &f.Phone, 64},
	} {
		if field.src == nil || utf8.RuneCountInString(*field.src) > field.limit || strings.IndexFunc(*field.src, unicode.IsControl) >= 0 || strings.ContainsAny(*field.src, "\u2028\u2029") {
			response.BadRequest(c, "Invalid invoice field")
			return
		}
		*field.dst = strings.TrimSpace(*field.src)
	}
	if f == (service.InvoiceFields{}) {
		response.BadRequest(c, "Invoice details are empty")
		return
	}
	if !response.ErrorFrom(c, repo.SaveInvoiceProfile(ctx, id, *req.Version, f)) {
		response.Success(c, gin.H{"version": *req.Version + 1})
	}
}
