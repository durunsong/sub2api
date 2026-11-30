package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type weightedTokenCyberPrivateContextKey struct{}

type weightedTokenCyberBillingResult struct {
	command service.UsageBillingCommand
	ctxErr  error
	private any
}

type weightedTokenCyberBillingRepo struct {
	service.UsageBillingRepository
	commands chan weightedTokenCyberBillingResult
}

func (r *weightedTokenCyberBillingRepo) Apply(ctx context.Context, command *service.UsageBillingCommand) (*service.UsageBillingApplyResult, error) {
	r.commands <- weightedTokenCyberBillingResult{command: *command, ctxErr: ctx.Err(), private: ctx.Value(weightedTokenCyberPrivateContextKey{})}
	return &service.UsageBillingApplyResult{Applied: false}, nil
}

func TestWeightedTokenCyberBillingRetainsFrozenMultiplierAfterRequestCancellation(t *testing.T) {
	group := &service.Group{ID: 4, SubscriptionType: service.SubscriptionTypeSubscription,
		TokenQuota: service.TokenQuotaConfig{Enabled: true, ModelMultipliers: map[string]float64{"gpt-5.4": 4}}}
	parent := context.WithValue(context.Background(), weightedTokenCyberPrivateContextKey{}, "request-only content")
	frozen, err := service.WithTokenQuotaModel(parent, group, "gpt-5.4")
	require.NoError(t, err)
	requestCtx, cancel := context.WithCancel(frozen)
	cancel()
	// A later configuration must not reprice usage admitted at four times.
	group.TokenQuota.ModelMultipliers["gpt-5.4"] = 2
	key := &service.APIKey{ID: 3, GroupID: &group.ID, Group: group, User: &service.User{ID: 1}}
	account := &service.Account{ID: 2, Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey}
	subscription := &service.UserSubscription{ID: 7, UserID: 1, GroupID: group.ID, TokenQuotaEnabled: true}
	billing := &weightedTokenCyberBillingRepo{commands: make(chan weightedTokenCyberBillingResult, 1)}
	logs := &openAIWSUsageHandlerUsageLogRepoStub{created: make(chan *service.UsageLog, 1)}
	cfg := &config.Config{}
	gateway := service.NewOpenAIGatewayService(nil, logs, billing, nil, nil, nil, nil, cfg,
		nil, nil, service.NewBillingService(cfg, nil), nil, nil, nil, &service.DeferredService{},
		nil, nil, nil, nil, nil, nil, nil)
	h := &OpenAIGatewayHandler{gatewayService: gateway}
	c := newTestGinContext()
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil).WithContext(requestCtx)
	c.Writer.Header().Set("X-Request-Id", "weighted-cyber-frozen")
	service.MarkOpsCyberPolicy(c, service.CyberPolicyMark{UpstreamStatus: 400, UpstreamInTok: 60, UpstreamOutTok: 20})

	h.recordCyberPolicyIfMarked(requestCtx, c, key, account, subscription, "gpt-5.4", true, nil, service.ChannelUsageFields{}, "")

	select {
	case result := <-billing.commands:
		require.Equal(t, 20.0, result.command.SubscriptionTokens)
		require.Equal(t, 60, result.command.InputTokens)
		require.Equal(t, 20, result.command.OutputTokens)
		require.NoError(t, result.ctxErr)
		require.Nil(t, result.private, "the worker must not retain unrelated request context")
	case <-time.After(3 * time.Second):
		t.Fatal("cyber usage was not billed")
	}
	select {
	case log := <-logs.created:
		require.Equal(t, 80, log.TotalTokens())
	case <-time.After(3 * time.Second):
		t.Fatal("cyber usage log was not recorded")
	}
}
