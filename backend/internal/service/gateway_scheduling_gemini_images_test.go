//go:build unit

package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/stretchr/testify/require"
)

func TestGatewaySchedulingCompositeGeminiImages(t *testing.T) {
	const model = "gemini-3.1-flash-image"
	const groupID int64 = 12
	const text, low = "gemini-2.5-pro", "gemini-2.5-flash-image"
	for _, tc := range []struct {
		name, firstType, target, tier string
		batch, bridge, onlyFirst      bool
		wantID                        int64
	}{
		{"sticky snapshot", AccountTypeAPIKey, text, "", true, true, false, 2},
		{"legacy sticky", AccountTypeServiceAccount, text, "", false, true, false, 2},
		{"no image account", AccountTypeAPIKey, text, "", true, true, true, 0},
		{"native still allows text mapping", AccountTypeAPIKey, text, "", true, false, false, 1},
		{"OAuth forwards the requested model", AccountTypeOAuth, low, "4K", true, true, false, 1},
		{"2K skips sticky 1K account", AccountTypeAPIKey, low, "2K", true, true, false, 2},
		{"4K skips legacy sticky 1K account", AccountTypeServiceAccount, low, "4K", false, true, false, 2},
		{"no 2K account", AccountTypeAPIKey, low, "2K", true, true, true, 0},
		{"1K retains sticky 1K account", AccountTypeAPIKey, low, "1K", true, true, false, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fixture := &snapshotHydrationCache{accounts: map[int64]*Account{}}
			add := func(id int64, typ, target string) {
				a := &Account{ID: id, Platform: PlatformGemini, Type: typ, Priority: int(id), Concurrency: 1,
					Status: StatusActive, Schedulable: true, GroupIDs: []int64{groupID},
					AccountGroups: []AccountGroup{{AccountID: id, GroupID: groupID}},
					Credentials:   map[string]any{"model_mapping": map[string]any{model: target}}}
				fixture.snapshot = append(fixture.snapshot, a)
				fixture.accounts[id] = a
			}
			add(1, tc.firstType, tc.target)
			if !tc.onlyFirst {
				add(2, AccountTypeAPIKey, model)
			}
			cfg := testConfig()
			cfg.Gateway.Scheduling.LoadBatchEnabled = tc.batch
			slots := &mockConcurrencyCache{}
			svc := &GatewayService{cfg: cfg, concurrencyService: NewConcurrencyService(slots),
				schedulerSnapshot: NewSchedulerSnapshotService(fixture, nil, nil, nil, nil),
				cache:             &mockGatewayCacheForPlatform{sessionBindings: map[string]int64{"sticky": 1}}}
			ctx := context.WithValue(t.Context(), ctxkey.ForcePlatform, PlatformGemini)
			if tc.bridge {
				ctx = context.WithValue(ctx, ctxkey.CompositeGeminiImages, true)
			}
			if tc.tier != "" {
				ctx = context.WithValue(ctx, ctxkey.CompositeGeminiImageTier, tc.tier)
			}
			gid := groupID
			selected, err := svc.SelectAccountWithLoadAwareness(ctx, &gid, "sticky", model, nil, "", 0)
			if tc.wantID == 0 {
				require.ErrorIs(t, err, ErrNoAvailableAccounts)
				require.Nil(t, selected)
				require.Zero(t, slots.acquireAccountCalls)
				return
			}
			require.NoError(t, err)
			require.True(t, selected.Acquired)
			defer selected.ReleaseFunc()
			require.Equal(t, tc.wantID, selected.Account.ID)
			require.Equal(t, 1, slots.acquireAccountCalls)
		})
	}
}

func TestCompositeGeminiImageSupportsTier(t *testing.T) {
	for _, tc := range []struct {
		model, tier string
		want        bool
	}{
		{"gemini-2.5-flash-image", "", true},
		{"gemini-2.5-flash-image", "1K", true},
		{"gemini-2.5-flash-image", "2K", false},
		{"gemini-3.1-flash-lite-image", "4K", false},
		{"gemini-3-pro-image-preview", "4K", true},
		{"gemini-3.1-flash-image", "2K", true},
		{"gemini-nano-banana-2.1", "4K", true},
		{"gemini-2.5-pro", "", false},
		{"gemini-3-pro-image-preview/other-image", "2K", false},
		{"gemini-3-pro-image-preview", "8K", false},
	} {
		require.Equalf(t, tc.want, CompositeGeminiImageSupportsTier(tc.model, tc.tier), "model=%q tier=%q", tc.model, tc.tier)
	}
}
