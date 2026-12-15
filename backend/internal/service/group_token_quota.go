package service

import (
	"context"
	"math"
	"strings"
	"unicode"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

// ValidateTokenQuotaConfig validates the final group state, including partial updates.
func ValidateTokenQuotaConfig(group *Group) error {
	cfg := group.TokenQuota
	if !cfg.Enabled {
		return nil
	}
	invalid := func(message string) error { return infraerrors.BadRequest("INVALID_TOKEN_QUOTA", message) }
	if !group.IsSubscriptionType() {
		return invalid("token quota requires a subscription group")
	}
	if group.DailyLimitUSD != nil || group.WeeklyLimitUSD != nil || group.MonthlyLimitUSD != nil {
		return invalid("token quota cannot be combined with USD subscription limits")
	}
	if group.FallbackGroupID != nil || group.FallbackGroupIDOnInvalidRequest != nil {
		return invalid("token quota does not support fallback groups")
	}
	if group.AllowImageGeneration || group.AllowBatchImageGeneration || group.AllowLive {
		return invalid("token quota supports text requests only; disable image, batch image and live generation")
	}
	if cfg.TotalTokens < 1 || cfg.TotalTokens > 1000000000000 {
		return invalid("total_tokens must be an integer between 1 and 1000000000000")
	}
	if len(cfg.ModelMultipliers) == 0 || len(cfg.ModelMultipliers) > 500 {
		return invalid("token quota requires between 1 and 500 model multipliers")
	}
	validModel := func(model string) bool {
		return model != "" && len(model) <= 256 && !strings.ContainsAny(model, "*?\\") && strings.IndexFunc(model, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) < 0
	}
	if !validModel(cfg.BaseModel) {
		return invalid("base_model must be an exact model ID without whitespace or wildcards")
	}
	if multiplier, ok := cfg.ModelMultipliers[cfg.BaseModel]; !ok || multiplier != 1 {
		return invalid("base_model must have multiplier 1")
	}
	for model, multiplier := range cfg.ModelMultipliers {
		if !validModel(model) {
			return invalid("model multipliers require exact model IDs without whitespace or wildcards")
		}
		if math.IsNaN(multiplier) || math.IsInf(multiplier, 0) || multiplier < 0.000001 || multiplier > 1000000 {
			return invalid("model multipliers must be finite numbers between 0.000001 and 1000000")
		}
	}
	return nil
}

// TokenQuotaIdentityChanged reports whether the subscription metering mode changed.
// The baseline model is only a display/reference label; changing it or its
// multipliers affects future usage only, just like any other multiplier edit.
func TokenQuotaIdentityChanged(previous, next TokenQuotaConfig) bool {
	return previous.Enabled != next.Enabled
}

func (s *adminServiceImpl) validateTokenQuotaUpdate(ctx context.Context, id int64, previous TokenQuotaConfig, next *Group) error {
	if err := ValidateTokenQuotaConfig(next); err != nil {
		return err
	}
	if !TokenQuotaIdentityChanged(previous, next.TokenQuota) {
		return nil
	}
	checker, ok := s.groupRepo.(interface {
		HasSubscriptions(context.Context, int64) (bool, error)
	})
	if !ok {
		return infraerrors.BadRequest("TOKEN_QUOTA_IMMUTABLE", "cannot verify whether the group already has subscriptions")
	}
	exists, err := checker.HasSubscriptions(ctx, id)
	if err != nil {
		return err
	}
	if exists {
		return infraerrors.BadRequest("TOKEN_QUOTA_IMMUTABLE", "subscription metering mode cannot change after subscriptions exist")
	}
	return nil
}
