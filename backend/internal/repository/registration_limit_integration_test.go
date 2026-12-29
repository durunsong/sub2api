//go:build integration

package repository

import (
	"context"
	"fmt"
	"github.com/Wei-Shaw/sub2api/internal/pkg/signupguard"
	"net/http/httptest"
	"strings"
	"testing"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/server/routes"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestRegistrationLimit(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	settings := NewSettingRepository(client)
	users := NewUserRepository(client, integrationDB)
	t.Cleanup(func() {
		_, err := integrationDB.Exec(`DELETE FROM users WHERE email LIKE 'signup-limit-test-%@example.org'`)
		require.NoError(t, err)
	})
	ip := service.WithRegistrationIP(ctx, "192.0.2.55")
	create := func(ctx context.Context, name string) error {
		return users.Create(ctx, &service.User{
			Email: "signup-limit-test-" + name + "@example.org", PasswordHash: "test-only",
			Role: service.RoleUser, Status: service.StatusActive, Concurrency: 1,
		})
	}
	require.NoError(t, create(ip, "before"))
	policy := service.RegistrationLimit{Enabled: true, WindowHours: 1, MaxAccounts: 2}
	require.NoError(t, service.SetRegistrationLimit(ctx, settings, policy))
	t.Cleanup(func() { require.NoError(t, settings.Delete(ctx, "registration_ip_limit")) })
	tx, err := client.Tx(ip)
	require.NoError(t, err)
	require.NoError(t, create(dbent.NewTxContext(ip, tx), "rollback"))
	require.NoError(t, tx.Rollback())
	results := make(chan error, 8)
	for i := range 8 {
		go func() { results <- create(ip, fmt.Sprint(i)) }()
	}
	successes := 0
	for range 8 {
		if err := <-results; err == nil {
			successes++
		} else {
			require.ErrorIs(t, err, service.ErrRegistrationUnavailable)
		}
	}
	require.Equal(t, 2, successes)
	require.ErrorIs(t, create(service.WithRegistrationIP(ctx, "::ffff:192.0.2.55"), "mapped"), service.ErrRegistrationUnavailable)
	require.ErrorIs(t, create(service.WithRegistrationIP(ctx, ""), "missing"), service.ErrRegistrationUnavailable)
	require.NoError(t, create(service.WithRegistrationIP(ctx, "2001:db8::2"), "other"))
	require.NoError(t, create(ctx, "admin"))
	cfg := &config.Config{}
	cfg.JWT.Secret = "test-signup-only"
	svc := service.NewSettingService(settings, cfg)
	auth := service.NewAuthService(client, users, nil, NewRefreshTokenCache(integrationRedis), cfg, svc, nil, nil, nil, nil, nil, nil, nil, nil)
	require.NoError(t, settings.Set(ctx, service.SettingKeyRegistrationEnabled, "true"))
	t.Cleanup(func() { require.NoError(t, settings.Delete(ctx, service.SettingKeyRegistrationEnabled)) })

	// Exercise the real HTTP chain: trusted client address, no policy in response.
	previousMode := gin.Mode()
	gin.SetMode(gin.TestMode)
	t.Cleanup(func() { gin.SetMode(previousMode) })
	router := gin.New()
	require.NoError(t, router.SetTrustedProxies(nil))
	h := &handler.Handlers{Auth: handler.NewAuthHandler(cfg, auth, nil, svc, nil, nil, nil, nil), Setting: &handler.SettingHandler{}}
	routes.RegisterAuthRoutes(router.Group("/api/v1"), h, func(c *gin.Context) { c.Next() }, func(c *gin.Context) { c.Next() }, integrationRedis, svc, nil, cfg, nil)
	preflight := httptest.NewRequest("POST", "/api/v1/auth/registration-check", strings.NewReader(`{"hint":"`+signupguard.Digest("test")+`"}`))
	preflight.Header.Set("Content-Type", "application/json")
	preflight.RemoteAddr = "192.0.2.55:1234"
	out := httptest.NewRecorder()
	router.ServeHTTP(out, preflight)
	require.Equal(t, 200, out.Code)
	require.NotContains(t, out.Body.String(), "browser")
	require.NotContains(t, out.Body.String(), "limit")
	require.Len(t, out.Result().Cookies(), 2)
	require.True(t, out.Result().Cookies()[0].HttpOnly)
	req := httptest.NewRequest("POST", "/api/v1/auth/register", strings.NewReader(`{"email":"signup-limit-test-local@example.org","password":"example-password"}`))
	req.RemoteAddr = "192.0.2.55:1234"
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Forwarded-For", "192.0.2.11")
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)
	require.Equal(t, 403, w.Code, w.Body.String())
	require.JSONEq(t, `{"code":403,"reason":"REGISTRATION_UNAVAILABLE","message":"暂时无法注册，请联系管理员。"}`, w.Body.String())
	require.Empty(t, w.Header().Get("Retry-After"))
	_, _, err = auth.RegisterVerifiedOAuthEmailAccount(ip, "signup-limit-test-verified@example.org", "example-password", "", "github")
	require.ErrorIs(t, err, service.ErrRegistrationUnavailable)
	_, _, err = auth.LoginOrRegisterOAuthWithTokenPair(ip, "signup-limit-test-oauth@example.org", "oauth", "", "", "oidc")
	require.ErrorIs(t, err, service.ErrRegistrationUnavailable)
	_, err = integrationDB.Exec(`UPDATE registration_ip_events SET registered_at = NOW() - interval '61 minutes' WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'signup-limit-test-%@example.org')`)
	require.NoError(t, err)
	require.NoError(t, create(ip, "later"))
	policy.WindowHours = 2
	require.NoError(t, service.SetRegistrationLimit(ctx, settings, policy))
	require.ErrorIs(t, create(ip, "longer-window"), service.ErrRegistrationUnavailable)
	policy.Enabled = false
	require.NoError(t, service.SetRegistrationLimit(ctx, settings, policy))
	require.NoError(t, create(ip, "disabled"))
	require.NoError(t, settings.Set(ctx, "registration_ip_limit", `{"window_hours":1,"max_accounts":2}`))
	require.Error(t, create(ip, "corrupt"))
}
