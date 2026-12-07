package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCompositePoolPreservesKiroCapabilities(t *testing.T) {
	for _, accountType := range []string{AccountTypeOAuth, AccountTypeAPIKey} {
		t.Run(accountType, func(t *testing.T) {
			account := &Account{ID: 1, Platform: PlatformKiro, Type: accountType}
			require.True(t, GenericCompositePoolCountableAccount(account), "Kiro has local count_tokens support")
			require.True(t, genericCompositePoolAccountServable(account), "Kiro uses the existing generic forwarder")
			ctx := WithCompositeCandidatePlatforms(context.Background(), []string{PlatformAnthropic, PlatformKiro})
			require.True(t, genericCompositePoolAllowsAccount(ctx, account))
			require.False(t, genericCompositePoolAllowsAccount(WithCompositePoolDeniedPlatforms(ctx, []string{PlatformKiro}), account))
		})
	}
}

func TestCompositePoolSelectsAndFallsBackToKiro(t *testing.T) {
	groupID := int64(41001)
	model := "my-model"
	kiro := genericPoolTestAccount(1, PlatformKiro, groupID, 0, map[string]any{"model_mapping": map[string]any{model: "claude-sonnet-4-5"}}, nil)
	anthropic := genericPoolTestAccount(2, PlatformAnthropic, groupID, 5, map[string]any{"model_mapping": map[string]any{model: "claude-sonnet-4-5"}}, nil)
	s, _ := newGenericPoolTestService([]Account{kiro, anthropic}, newGenericPoolTestGroup(groupID), &compositePoolTestCache{}, nil)
	ctx := genericPoolTestContext([]string{PlatformKiro, PlatformAnthropic})
	selected, err := s.SelectAccountForModelWithExclusions(ctx, &groupID, "", model, nil)
	require.NoError(t, err)
	require.EqualValues(t, 1, selected.ID)
	selected, err = s.SelectAccountForModelWithExclusions(ctx, &groupID, "", model, map[int64]struct{}{2: {}})
	require.NoError(t, err)
	require.EqualValues(t, 1, selected.ID)
}
