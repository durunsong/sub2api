package admin

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type registrationSettingsStub struct {
	service.SettingRepository
	value string
}

func (s *registrationSettingsStub) GetValue(context.Context, string) (string, error) {
	if s.value == "" {
		return "", service.ErrSettingNotFound
	}
	return s.value, nil
}

func (s *registrationSettingsStub) Set(_ context.Context, _ string, value string) error {
	s.value = value
	return nil
}

func TestIPBanRegistrationSettings(t *testing.T) {
	h := NewIPBanHandler(nil, &registrationSettingsStub{})
	r := gin.New()
	r.GET("/", h.GetRegistrationLimit)
	r.PUT("/", h.UpdateRegistrationLimit)
	call := func(method, body string, want int) string {
		t.Helper()
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(method, "/", strings.NewReader(body)))
		require.Equal(t, want, w.Code, w.Body.String())
		return w.Body.String()
	}
	require.Contains(t, call("GET", "", 200), `"enabled":false`)
	valid := `{"enabled":true,"window_hours":12,"max_accounts":2}`
	call("PUT", valid, 200)
	for _, body := range []string{
		`{}`,
		`{"window_hours":12,"max_accounts":2}`,
		`{"enabled":true,"window_hours":0,"max_accounts":1}`,
		`{"enabled":true,"window_hours":721,"max_accounts":1}`,
		`{"enabled":true,"window_hours":12,"max_accounts":1.5}`,
		`{"enabled":true,"window_hours":12,"max_accounts":10001}`,
	} {
		call("PUT", body, 400)
	}
	require.Contains(t, call("GET", "", 200), valid)
	call("PUT", `{"enabled":false,"window_hours":12,"max_accounts":2}`, 200)
	require.Contains(t, call("GET", "", 200), `"enabled":false`)
}
