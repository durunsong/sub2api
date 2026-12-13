//go:build unit

package handler

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type invoiceStub struct {
	service.UserRepository
	target int64
	fields service.InvoiceFields
}

func (r *invoiceStub) GetInvoiceProfile(_ context.Context, id int64) (*service.InvoiceProfile, error) {
	r.target = id
	return &service.InvoiceProfile{UserID: id, Account: "owner@example.test", InvoiceFields: r.fields}, nil
}

func (r *invoiceStub) SaveInvoiceProfile(_ context.Context, id, version int64, f service.InvoiceFields) error {
	if version != 0 {
		return service.ErrInvoiceConflict
	}
	r.target = id
	r.fields = f
	return nil
}

func TestInvoiceProfileEndpoints(t *testing.T) {
	repo := &invoiceStub{}
	h := &UserHandler{userService: service.NewUserService(repo, nil, nil, nil)}
	router := gin.New()
	router.GET("/anonymous", h.MyInvoice)
	router.Use(func(c *gin.Context) { c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 11}) })
	router.GET("/me", h.MyInvoice)
	router.PUT("/me", h.MyInvoice)
	router.GET("/unprivileged/:id", h.AdminInvoice)
	router.Use(func(c *gin.Context) { c.Set(string(middleware.ContextKeyUserRole), service.RoleAdmin) })
	router.GET("/admin/:id", h.AdminInvoice)
	router.PUT("/admin/:id", h.AdminInvoice)
	request := func(method, path, body string, code int) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		require.Equal(t, code, w.Code, w.Body.String())
		return w
	}
	request("GET", "/anonymous", "", 401)
	request("GET", "/unprivileged/22", "", 403)
	w := request("GET", "/me?user_id=22", "", 200)
	require.EqualValues(t, 11, repo.target)
	require.Contains(t, w.Body.String(), "owner@example.test")
	require.NotContains(t, w.Body.String(), "bank_address")
	require.Contains(t, w.Header().Get("Cache-Control"), "no-store")
	body := `{"user_id":11,"version":0,"account_name":" Acme ","bank_name":"","bank_account":"0012","credit_code":"","company_address":"","phone":""}`
	for _, bad := range []string{strings.Replace(body, "11", "22", 1), strings.Replace(body, "0012", `0\n12`, 1), strings.Replace(body, "0012", strings.Repeat("0", 81), 1), strings.Replace(body, "{", `{"account":"spoof",`, 1), body + "{}", `{"version":0,"user_id":11}`} {
		request("PUT", "/me", bad, 400)
	}
	require.Empty(t, repo.fields)
	request("PUT", "/me", body, 200)
	require.Equal(t, "Acme", repo.fields.AccountName)
	require.Equal(t, "0012", repo.fields.BankAccount)
	request("GET", "/admin/22", "", 200)
	require.EqualValues(t, 22, repo.target)
	request("GET", "/admin/0", "", 400)
	request("PUT", "/admin/22", body, 400)
	request("PUT", "/admin/22", strings.Replace(body, "11", "22", 1), 200)
	require.EqualValues(t, 22, repo.target)
	request("PUT", "/me", strings.Replace(body, `"version":0`, `"version":1`, 1), 409)
}
