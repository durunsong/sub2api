package service

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/signupguard"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

const (
	registrationLimitKey       = "registration_ip_limit"
	MaxRegistrationWindowHours = 720
)

// This error is also used in OAuth redirects. Never include the signal or policy.
var ErrRegistrationUnavailable = infraerrors.Forbidden("REGISTRATION_UNAVAILABLE", "暂时无法注册，请联系管理员。")

type RegistrationLimit struct {
	Enabled     bool `json:"enabled"`
	WindowHours int  `json:"window_hours"`
	MaxAccounts int  `json:"max_accounts"`
}

// Require an explicit switch both on the wire and in stored settings. A partial
// document must not silently turn off an enabled policy.
func (l *RegistrationLimit) UnmarshalJSON(data []byte) error {
	var input struct {
		Enabled     *bool `json:"enabled"`
		WindowHours int   `json:"window_hours"`
		MaxAccounts int   `json:"max_accounts"`
	}
	if err := json.Unmarshal(data, &input); err != nil {
		return err
	}
	if input.Enabled == nil {
		return errors.New("missing registration policy switch")
	}
	*l = RegistrationLimit{Enabled: *input.Enabled, WindowHours: input.WindowHours, MaxAccounts: input.MaxAccounts}
	return nil
}

func (l RegistrationLimit) valid() bool {
	return l.WindowHours >= 1 && l.WindowHours <= MaxRegistrationWindowHours && l.MaxAccounts >= 1 && l.MaxAccounts <= 10000
}

func GetRegistrationLimit(ctx context.Context, repo SettingRepository) (RegistrationLimit, error) {
	raw, err := repo.GetValue(ctx, registrationLimitKey)
	if errors.Is(err, ErrSettingNotFound) {
		return RegistrationLimit{WindowHours: 24, MaxAccounts: 3}, nil
	}
	if err != nil {
		return RegistrationLimit{}, err
	}
	var limit RegistrationLimit
	if err := json.Unmarshal([]byte(raw), &limit); err != nil || !limit.valid() {
		return RegistrationLimit{}, errors.New("invalid stored registration policy")
	}
	return limit, nil
}

func SetRegistrationLimit(ctx context.Context, repo SettingRepository, limit RegistrationLimit) error {
	if !limit.valid() {
		return infraerrors.BadRequest("INVALID_REGISTRATION_POLICY", "Invalid registration policy")
	}
	raw, err := json.Marshal(limit)
	if err != nil {
		return err
	}
	return repo.Set(ctx, registrationLimitKey, string(raw))
}

type registrationIPKey struct{}

// WithRegistrationIP marks public auth requests, including an unresolved address.
// Admin-created accounts and internal provisioning do not carry this marker.
func WithRegistrationIP(ctx context.Context, ip string) context.Context {
	return context.WithValue(ctx, registrationIPKey{}, ip)
}

func RegistrationIP(ctx context.Context) (string, bool) {
	ip, ok := ctx.Value(registrationIPKey{}).(string)
	return ip, ok
}

func (s *SettingService) SignupDB() signupguard.DB {
	if s == nil {
		return nil
	}
	return signupguard.Database(s.settingRepo)
}
func (s *SettingService) SignupPolicy(ctx context.Context) (signupguard.Policy, error) {
	v, err := s.settingRepo.GetMultiple(ctx, []string{signupguard.Key})
	return signupguard.Parse(v[signupguard.Key]), err
}
