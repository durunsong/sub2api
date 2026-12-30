//go:build integration

package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/signupguard"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestSignupProtection(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	settings := NewSettingRepository(client)
	users := NewUserRepository(client, integrationDB)
	browser := signupguard.Digest("registration-test-browser")
	device := signupguard.Digest("registration-test-device")
	t.Cleanup(func() {
		_, _ = integrationDB.Exec(`DELETE FROM users WHERE email LIKE 'new-guard-test-%@example.org'`)
		_, _ = integrationDB.Exec(`DELETE FROM signup_events WHERE browser=$1`, browser)
		_, _ = integrationDB.Exec(`DELETE FROM signup_overrides WHERE digest=$1`, browser)
		_, _ = integrationDB.Exec(`DELETE FROM login_failure_windows WHERE subject=$1`, browser)
		_ = settings.Delete(ctx, signupguard.Key)
	})
	p := signupguard.Default()
	p.Browser.Limit = 1
	p.Browser.Action = "deny"
	p.Mode = "strict"
	save := func() {
		raw, err := json.Marshal(p)
		require.NoError(t, err)
		require.NoError(t, settings.Set(ctx, signupguard.Key, string(raw)))
	}
	save()
	create := func(i int) error {
		addr := fmt.Sprintf("192.0.2.%d", i+1)
		s := &signupguard.Session{IP: signupguard.IPHash(addr), Browser: browser, Device: device, Store: client, Policy: p}
		request := signupguard.With(service.WithRegistrationIP(ctx, addr), s)
		defer s.Finish(ctx)
		return users.Create(request, &service.User{Email: fmt.Sprintf("new-guard-test-%d@example.org", i), PasswordHash: "test-only", Role: service.RoleUser, Status: service.StatusActive, Concurrency: 1})
	}
	results := make(chan error, 6)
	for i := range 6 {
		go func() { results <- create(i) }()
	}
	success := 0
	for range 6 {
		if err := <-results; err == nil {
			success++
		} else {
			require.ErrorIs(t, err, service.ErrRegistrationUnavailable)
		}
	}
	require.Equal(t, 1, success)
	var count int
	require.NoError(t, integrationDB.QueryRow(`SELECT count(*) FROM signup_events WHERE browser=$1 AND user_id IS NOT NULL`, browser).Scan(&count))
	require.Equal(t, 1, count)
	// Turning off a rule must also stop its temporary automatic holds.
	p.Browser.Enabled = false
	save()
	require.NoError(t, create(11))
	p.Browser.Enabled = true
	p.Mode = "observe"
	save()
	require.NoError(t, create(7))
	p.Mode = "gentle"
	p.Captcha = "smart"
	save()
	require.ErrorIs(t, create(8), service.ErrRegistrationUnavailable)
	s := &signupguard.Session{IP: signupguard.IPHash("192.0.2.9"), Browser: browser, Store: client}
	require.NoError(t, s.Approve(ctx))
	require.NoError(t, create(8))
	require.ErrorIs(t, create(9), service.ErrRegistrationUnavailable)
	_, err := integrationDB.Exec(`INSERT INTO signup_overrides(kind,digest,note) VALUES('browser',$1,'test')`, browser)
	require.NoError(t, err)
	require.NoError(t, create(10))
	for i := 0; i < 5; i++ {
		require.False(t, signupguard.LoginHeld(ctx, client, browser))
		require.NoError(t, signupguard.FailLogin(ctx, client, browser))
	}
	require.True(t, signupguard.LoginHeld(ctx, client, browser))
	require.False(t, signupguard.LoginHeld(ctx, client, device))

	for _, view := range []string{"registrations", "risks", "devices"} {
		rows, e := signupguard.Events(ctx, client, view, browser, 1, true)
		require.NoError(t, e)
		require.NotEmpty(t, rows)
	}
	items, e := signupguard.Exceptions(ctx, client)
	require.NoError(t, e)
	require.NotEmpty(t, items)
	require.Error(t, signupguard.SetException(ctx, client, signupguard.Exception{Kind: "hold", Digest: browser}, false))
	require.NoError(t, signupguard.SetException(ctx, client, signupguard.Exception{Kind: "browser", Digest: browser}, true))
}

func TestIPBanAdminLoginProtection(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	svc := service.NewIPBanService(NewIPBanRepository(integrationDB))
	const addr = "203.0.113.70"
	const first, other = "admin@example.org", "admin2@example.org"
	subject := signupguard.Digest(first + "\x00" + addr)
	otherSubject := signupguard.Digest(other + "\x00" + addr)
	t.Cleanup(func() {
		_, err := integrationDB.Exec(`DELETE FROM login_failure_windows WHERE subject IN ($1, $2)`, subject, otherSubject)
		require.NoError(t, err)
	})

	require.NoError(t, svc.BanFailedAdminLogin(ctx, first, addr))
	rows, _, err := svc.List(ctx, pagination.PaginationParams{Page: 1, PageSize: 10}, service.IPBanListFilters{Search: addr, RuleType: "ip", Status: "effective"})
	require.NoError(t, err)
	require.Len(t, rows, 1)
	ban := rows[0]
	t.Cleanup(func() { require.NoError(t, svc.Delete(ctx, ban.ID)) })
	require.Equal(t, addr, ban.Pattern)
	require.Equal(t, service.IPBanSourceAdminLogin, ban.Source)
	require.NotNil(t, ban.ExpiresAt)
	require.WithinDuration(t, time.Now().Add(24*time.Hour), *ban.ExpiresAt, 5*time.Second)
	require.False(t, signupguard.LoginHeld(ctx, client, subject))

	// An overlapping attempt for another account must not extend the IP ban.
	require.NoError(t, svc.BanFailedAdminLogin(ctx, other, addr))
	matched, blocked, err := svc.CheckClient(ctx, addr, "Mozilla")
	require.NoError(t, err)
	require.True(t, blocked)
	require.Equal(t, ban.ID, matched.ID)
	require.Equal(t, ban.ExpiresAt, matched.ExpiresAt)

	// A manual disable takes precedence, but the account window still counts.
	disabled := service.IPBanStatusInactive
	_, err = svc.Update(ctx, ban.ID, service.UpdateIPBanInput{Status: &disabled})
	require.NoError(t, err)
	for i := 0; i < 4; i++ {
		require.NoError(t, svc.BanFailedAdminLogin(ctx, first, addr))
	}
	_, blocked, err = svc.CheckClient(ctx, addr, "Mozilla")
	require.NoError(t, err)
	require.False(t, blocked)
	require.True(t, signupguard.LoginHeld(ctx, client, subject))
	require.False(t, signupguard.LoginHeld(ctx, client, otherSubject))
}
