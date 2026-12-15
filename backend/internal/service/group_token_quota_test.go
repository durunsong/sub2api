//go:build unit

package service

import (
	"context"
	"encoding/json"
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

func validTokenQuotaGroup() *Group {
	return &Group{ID: 1, Platform: PlatformGemini, SubscriptionType: SubscriptionTypeSubscription, TokenQuota: TokenQuotaConfig{Enabled: true, TotalTokens: 100000000, BaseModel: "gemini-pro", ModelMultipliers: map[string]float64{"gemini-pro": 1, "gemini-flash": 4}}}
}

func TestValidateTokenQuotaConfig(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*Group)
	}{
		{"standard group", func(g *Group) { g.SubscriptionType = SubscriptionTypeStandard }},
		{"zero quota", func(g *Group) { g.TokenQuota.TotalTokens = 0 }},
		{"oversized quota", func(g *Group) { g.TokenQuota.TotalTokens = 1000000000001 }},
		{"base absent", func(g *Group) { g.TokenQuota.BaseModel = "other" }},
		{"base multiplier", func(g *Group) { g.TokenQuota.ModelMultipliers["gemini-pro"] = 2 }},
		{"wildcard", func(g *Group) { g.TokenQuota.ModelMultipliers["gemini-*"] = 1 }},
		{"whitespace duplicate", func(g *Group) { g.TokenQuota.ModelMultipliers[" gemini-pro"] = 1 }},
		{"zero multiplier", func(g *Group) { g.TokenQuota.ModelMultipliers["gemini-flash"] = 0 }},
		{"tiny multiplier", func(g *Group) { g.TokenQuota.ModelMultipliers["gemini-flash"] = 0.0000001 }},
		{"huge multiplier", func(g *Group) { g.TokenQuota.ModelMultipliers["gemini-flash"] = 1000001 }},
		{"nan", func(g *Group) { g.TokenQuota.ModelMultipliers["gemini-flash"] = math.NaN() }},
		{"inf", func(g *Group) { g.TokenQuota.ModelMultipliers["gemini-flash"] = math.Inf(1) }},
		{"USD limit", func(g *Group) { v := 0.0; g.DailyLimitUSD = &v }},
		{"images", func(g *Group) { g.AllowImageGeneration = true }},
		{"batch images", func(g *Group) { g.AllowBatchImageGeneration = true }},
		{"live", func(g *Group) { g.AllowLive = true }},
		{"fallback", func(g *Group) { id := int64(2); g.FallbackGroupID = &id }},
		{"invalid request fallback", func(g *Group) { id := int64(2); g.FallbackGroupIDOnInvalidRequest = &id }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			g := validTokenQuotaGroup()
			tc.mutate(g)
			require.Error(t, ValidateTokenQuotaConfig(g))
		})
	}
	require.NoError(t, ValidateTokenQuotaConfig(validTokenQuotaGroup()))
	require.NoError(t, ValidateTokenQuotaConfig(&Group{}))
}

type tokenQuotaGroupRepoStub struct {
	groupRepoStubForAdmin
	hasSubscriptions bool
}

func (s *tokenQuotaGroupRepoStub) HasSubscriptions(context.Context, int64) (bool, error) {
	return s.hasSubscriptions, nil
}

func TestAdminGroupTokenQuotaUpdateImmutability(t *testing.T) {
	existing := validTokenQuotaGroup()
	repo := &tokenQuotaGroupRepoStub{groupRepoStubForAdmin: groupRepoStubForAdmin{getByID: existing}, hasSubscriptions: true}
	svc := &adminServiceImpl{groupRepo: repo}
	cfg := validTokenQuotaGroup().TokenQuota
	cfg.Enabled = false
	_, err := svc.UpdateGroup(context.Background(), 1, &UpdateGroupInput{TokenQuota: &cfg})
	require.Error(t, err)
	require.Nil(t, repo.updated)
}

func TestAdminGroupTokenQuotaAllowsBaseModelChangeAfterSubscriptions(t *testing.T) {
	existing := validTokenQuotaGroup()
	repo := &tokenQuotaGroupRepoStub{groupRepoStubForAdmin: groupRepoStubForAdmin{getByID: existing}, hasSubscriptions: true}
	svc := &adminServiceImpl{groupRepo: repo}
	cfg := validTokenQuotaGroup().TokenQuota
	cfg.BaseModel = "gemini-flash"
	cfg.ModelMultipliers = map[string]float64{"gemini-pro": 1, "gemini-flash": 1, "gemini-new": 2}
	got, err := svc.UpdateGroup(context.Background(), 1, &UpdateGroupInput{TokenQuota: &cfg})
	require.NoError(t, err)
	require.Equal(t, cfg, got.TokenQuota)
	require.NotNil(t, repo.updated)
}

func TestAdminGroupTokenQuotaAllowsFutureGrantAndMultiplierChanges(t *testing.T) {
	existing := validTokenQuotaGroup()
	repo := &tokenQuotaGroupRepoStub{groupRepoStubForAdmin: groupRepoStubForAdmin{getByID: existing}, hasSubscriptions: true}
	svc := &adminServiceImpl{groupRepo: repo}
	cfg := validTokenQuotaGroup().TokenQuota
	cfg.TotalTokens = 200000000
	cfg.ModelMultipliers["gemini-flash"] = 8
	got, err := svc.UpdateGroup(context.Background(), 1, &UpdateGroupInput{TokenQuota: &cfg})
	require.NoError(t, err)
	require.Equal(t, cfg, got.TokenQuota)
}

func TestAdminGroupTokenQuotaCreateOverridesAutomaticMediaDefault(t *testing.T) {
	repo := &groupRepoStubForAdmin{}
	svc := &adminServiceImpl{groupRepo: repo}
	cfg := validTokenQuotaGroup().TokenQuota
	got, err := svc.CreateGroup(context.Background(), &CreateGroupInput{Name: "quota", Platform: PlatformGemini, RateMultiplier: 1, SubscriptionType: SubscriptionTypeSubscription, TokenQuota: cfg})
	require.NoError(t, err)
	require.False(t, got.AllowImageGeneration)
	require.False(t, got.AllowBatchImageGeneration)
	require.Equal(t, cfg, got.TokenQuota)
	_, err = svc.CreateGroup(context.Background(), &CreateGroupInput{Name: "bad", Platform: PlatformGemini, RateMultiplier: 1, SubscriptionType: SubscriptionTypeSubscription, TokenQuota: cfg, AllowImageGeneration: true})
	require.Error(t, err)
}

func TestTokenQuotaDuplicateOwnsMultiplierMap(t *testing.T) {
	original := validTokenQuotaGroup()
	copy := cloneGroupForDuplicate(original, "operation")
	require.Equal(t, original.TokenQuota, copy.TokenQuota)
	copy.TokenQuota.ModelMultipliers["gemini-flash"] = 8
	require.Equal(t, 4.0, original.TokenQuota.ModelMultipliers["gemini-flash"])
}

func TestAPIKeyAuthTokenQuotaRoundTrip(t *testing.T) {
	group := validTokenQuotaGroup()
	group.Status = StatusActive
	group.Hydrated = true
	key := &APIKey{ID: 1, UserID: 1, GroupID: &group.ID, Key: "quota-auth-test", Status: StatusActive, User: &User{ID: 1, Status: StatusActive}, Group: group}
	svc := &APIKeyService{}
	payload, err := json.Marshal(&APIKeyAuthCacheEntry{Snapshot: svc.snapshotFromAPIKey(context.Background(), key)})
	require.NoError(t, err)
	var cached APIKeyAuthCacheEntry
	require.NoError(t, json.Unmarshal(payload, &cached))
	restored, used, err := svc.applyAuthCacheEntry(key.Key, &cached)
	require.NoError(t, err)
	require.True(t, used)
	require.Equal(t, group.TokenQuota, restored.Group.TokenQuota)
	cached.Snapshot.Version = 28
	_, used, err = svc.applyAuthCacheEntry(key.Key, &cached)
	require.NoError(t, err)
	require.False(t, used)
}
