//go:build unit

package service

import (
	"context"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"
)

type weightedTokenBillingRepoStub struct {
	UsageBillingRepository
	command *UsageBillingCommand
}

func (r *weightedTokenBillingRepoStub) Apply(_ context.Context, cmd *UsageBillingCommand) (*UsageBillingApplyResult, error) {
	r.command = cmd
	return &UsageBillingApplyResult{Applied: false}, nil
}

func weightedTokenTestGroup() *Group {
	return &Group{ID: 4, TokenQuota: TokenQuotaConfig{Enabled: true, TotalTokens: 100000000, BaseModel: "glm", ModelMultipliers: map[string]float64{"glm": 1, "flash": 4, "third": 3}}}
}

func TestWeightedTokenBillingDebitsBaselineAndPreservesRawUsage(t *testing.T) {
	for _, tc := range []struct {
		model string
		raw   int
		want  float64
	}{
		{"glm", 80000000, 80000000}, {"flash", 80000000, 20000000}, {"flash", 1, .25}, {"third", 1, .33333334},
	} {
		t.Run(fmt.Sprintf("%s/%d", tc.model, tc.raw), func(t *testing.T) {
			subID := int64(7)
			log := &UsageLog{Model: "upstream-name", RequestedModel: tc.model, InputTokens: tc.raw, SubscriptionID: &subID}
			p := &postUsageBillingParams{Cost: &CostBreakdown{}, User: &User{ID: 1}, Account: &Account{ID: 2}, APIKey: &APIKey{ID: 3, Group: weightedTokenTestGroup()}, Subscription: &UserSubscription{ID: subID}, IsSubscriptionBill: true, Tokens: int64(tc.raw)}
			repo := &weightedTokenBillingRepoStub{}
			_, err := applyUsageBilling(context.Background(), "weighted", log, p, &billingDeps{deferredService: &DeferredService{}}, repo)
			require.NoError(t, err)
			require.NotNil(t, repo.command)
			require.Equal(t, tc.raw, repo.command.InputTokens)
			require.Equal(t, tc.want, repo.command.SubscriptionTokens)
		})
	}
}

func TestWeightedTokenBillingRejectsUnconfiguredModel(t *testing.T) {
	p := &postUsageBillingParams{Cost: &CostBreakdown{}, User: &User{ID: 1}, Account: &Account{ID: 2}, APIKey: &APIKey{ID: 3, Group: weightedTokenTestGroup()}, Subscription: &UserSubscription{ID: 7}, IsSubscriptionBill: true, Tokens: 1}
	repo := &weightedTokenBillingRepoStub{}
	_, err := applyUsageBilling(context.Background(), "weighted", &UsageLog{RequestedModel: "unknown", InputTokens: 1}, p, &billingDeps{deferredService: &DeferredService{}}, repo)
	require.Error(t, err)
	require.Nil(t, repo.command)
}

func TestWeightedTokenGroupRequiresModelAdmission(t *testing.T) {
	require.True(t, weightedTokenTestGroup().ModelAllowlistEnabled())
}

func TestWeightedTokenGeminiToolsOnlyPermitFunctionDeclarations(t *testing.T) {
	for _, body := range []string{
		`{"tools":[{"fileSearch":{}}]}`,
		`{"tools":[{"urlContext":{}}]}`,
		`{"tools":[{"functionDeclarations":[],"googleMaps":{}}]}`,
	} {
		require.False(t, TokenQuotaTextRequestSupported("/v1beta/models/flash:generateContent", []byte(body)), body)
	}
	require.True(t, TokenQuotaTextRequestSupported("/v1beta/models/flash:generateContent", []byte(`{"tools":[{"functionDeclarations":[{"name":"local_search","parameters":{"type":"object"}}]}]}`)))
}

func TestWeightedTokenSnapshotSurvivesConfigurationChangesAndWorker(t *testing.T) {
	group := weightedTokenTestGroup()
	ctx, err := WithTokenQuotaModel(context.Background(), group, "flash")
	require.NoError(t, err)
	group.TokenQuota.ModelMultipliers["flash"] = 2
	worker := CopyTokenQuotaBillingContext(ctx, context.Background())
	p := &postUsageBillingParams{APIKey: &APIKey{Group: group}, Subscription: &UserSubscription{ID: 7}, IsSubscriptionBill: true, Tokens: 80}
	debit, err := subscriptionTokenDebit(worker, &UsageLog{RequestedModel: "rewritten-upstream-model"}, p)
	require.NoError(t, err)
	require.Equal(t, 20.0, debit)
	require.True(t, HasTokenQuotaBillingContext(worker))
}

func TestWeightedTokenBillingRejectsLegacyFallback(t *testing.T) {
	p := &postUsageBillingParams{Cost: &CostBreakdown{}, User: &User{ID: 1}, Account: &Account{ID: 2}, APIKey: &APIKey{ID: 3, Group: weightedTokenTestGroup()}, Subscription: &UserSubscription{ID: 7}, IsSubscriptionBill: true, Tokens: 1}
	_, err := applyUsageBilling(context.Background(), "weighted", &UsageLog{RequestedModel: "flash", InputTokens: 1}, p, &billingDeps{}, nil)
	require.ErrorIs(t, err, ErrTokenQuotaBillingUnavailable)
}

func TestWeightedTokenFingerprintIncludesBaselineDebit(t *testing.T) {
	base := &UsageBillingCommand{RequestID: "one", InputTokens: 1}
	before := buildUsageBillingFingerprint(base)
	base.SubscriptionTokens = .25
	weighted := buildUsageBillingFingerprint(base)
	require.NotEqual(t, before, weighted)
	base.SubscriptionTokens = .5
	require.NotEqual(t, weighted, buildUsageBillingFingerprint(base))
	base.SubscriptionTokens = 0
	require.Equal(t, before, buildUsageBillingFingerprint(base))
}

func TestWeightedTokenAllowlistIntersectsConfiguredModels(t *testing.T) {
	group := weightedTokenTestGroup()
	group.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"flash", "unknown"}}
	list := group.EffectiveModelAllowlist()
	require.True(t, list.Allows("flash"))
	require.False(t, list.Allows("glm"))
	require.False(t, list.Allows("unknown"))
	require.False(t, list.Allows("FLASH"))
	require.False(t, list.Allows("flash-thinking"))
	require.Equal(t, []string{"flash"}, list.FilterForListing([]string{"glm", "flash", "unknown"}))
}

func TestWeightedTokenRecordUsageUsesDisjointBucketsAcrossProtocols(t *testing.T) {
	for _, protocol := range []string{"openai", "anthropic"} {
		t.Run(protocol, func(t *testing.T) {
			group := weightedTokenTestGroup()
			group.SubscriptionType = "subscription"
			group.RateMultiplier = 0
			key := &APIKey{ID: 3, Group: group, GroupID: &group.ID}
			user, account, subscription := &User{ID: 1}, &Account{ID: 2}, &UserSubscription{ID: 7, TokenQuotaEnabled: true}
			logs := &openAIRecordUsageLogRepoStub{inserted: true}
			billing := &openAIRecordUsageBillingRepoStub{result: &UsageBillingApplyResult{Applied: true}}
			ctx, err := WithTokenQuotaModel(context.Background(), group, "flash")
			require.NoError(t, err)
			if protocol == "openai" {
				svc := newOpenAIRecordUsageServiceWithBillingRepoForTest(logs, billing, &openAIRecordUsageUserRepoStub{}, &openAIRecordUsageSubRepoStub{}, nil)
				err = svc.RecordUsage(ctx, &OpenAIRecordUsageInput{APIKey: key, User: user, Account: account, Subscription: subscription, Result: &OpenAIForwardResult{Model: "gpt-5.1", Usage: OpenAIUsage{InputTokens: 100, CacheReadInputTokens: 20, CacheCreationInputTokens: 30, OutputTokens: 20}}})
			} else {
				svc := newGatewayRecordUsageServiceWithBillingRepoForTest(logs, billing, &openAIRecordUsageUserRepoStub{}, &openAIRecordUsageSubRepoStub{})
				err = svc.RecordUsage(ctx, &RecordUsageInput{APIKey: key, User: user, Account: account, Subscription: subscription, Result: &ForwardResult{Model: "claude-sonnet-4", Usage: ClaudeUsage{InputTokens: 50, CacheReadInputTokens: 20, CacheCreationInputTokens: 30, OutputTokens: 20}}})
			}
			require.NoError(t, err)
			require.NotNil(t, billing.lastCmd)
			require.Equal(t, 30.0, billing.lastCmd.SubscriptionTokens)
			require.Zero(t, billing.lastCmd.SubscriptionCost)
			require.Zero(t, billing.lastCmd.BalanceCost)
			require.Equal(t, 120, logs.lastLog.TotalTokens())
			require.Equal(t, 50, logs.lastLog.InputTokens)
		})
	}
}
