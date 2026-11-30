package handler

import (
	"context"
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestWeightedTokenWorkerRetainsAdmissionSnapshot(t *testing.T) {
	group := &service.Group{ID: 7, TokenQuota: service.TokenQuotaConfig{Enabled: true, ModelMultipliers: map[string]float64{"flash": 4}}}
	parent, err := service.WithTokenQuotaModel(context.Background(), group, "flash")
	require.NoError(t, err)
	called := false
	task, _ := wrapUsageRecordTaskContext(parent, func(worker context.Context) {
		called = true
		require.True(t, service.HasTokenQuotaBillingContext(worker))
	})
	task(context.Background())
	require.True(t, called)
}

type weightedTokenWSSubscriptionRepo struct {
	service.UserSubscriptionRepository
	subscription service.UserSubscription
	exhausted    atomic.Bool
}

func (r *weightedTokenWSSubscriptionRepo) GetByID(context.Context, int64) (*service.UserSubscription, error) {
	current := r.subscription
	if r.exhausted.Load() {
		current.TokenQuotaUsed = current.TokenQuotaTotal
	}
	return &current, nil
}

func TestWeightedTokenWebSocketRechecksQuotaBeforeEveryTurn(t *testing.T) {
	for _, mode := range []string{service.OpenAIWSIngressModePassthrough, service.OpenAIWSIngressModeDedicated} {
		t.Run(mode, func(t *testing.T) {
			group := wsAllowlistGroup(false)
			group.TokenQuota = service.TokenQuotaConfig{Enabled: true, BaseModel: "gpt-5.4", TotalTokens: 100, ModelMultipliers: map[string]float64{"gpt-5.4": 1}}
			repo := &weightedTokenWSSubscriptionRepo{subscription: service.UserSubscription{ID: 7, UserID: 1701, GroupID: group.ID, Status: service.SubscriptionStatusActive, TokenQuotaEnabled: true, TokenQuotaTotal: 100}}
			runOpenAIResponsesWebSocketUsageLogCase(t, openAIResponsesWSUsageLogCase{
				firstPayload:  `{"type":"response.create","model":"gpt-5.4"}`,
				secondPayload: `{"type":"response.create","model":"gpt-5.4"}`,
				group:         group, subscription: &repo.subscription, subscriptionRepo: repo, ingressMode: mode,
				afterFirstUpstreamRequest: func(*service.ChannelService) error { repo.exhausted.Store(true); return nil },
				secondTurnCloseExpected:   true, closeReason: "billing check failed",
			})
		})
	}
}

func TestWeightedTokenWebSocketUnknownModelAndMediaRejectedBeforeUpstream(t *testing.T) {
	group := wsAllowlistGroup(false)
	group.TokenQuota = service.TokenQuotaConfig{Enabled: true, BaseModel: "gpt-5.4", TotalTokens: 100, ModelMultipliers: map[string]float64{"gpt-5.4": 1, "flash": 4}}
	for _, tc := range []struct{ payload, reason string }{
		{`{"type":"response.create","model":"gpt-4.1"}`, "not available for this group"},
		{`{"type":"response.create","model":"flash","model":"gpt-5.4"}`, "not available for this group"},
		{`{"type":"response.create","model":"gpt-5.4","tools":[{"type":"image_generation"}]}`, "text token requests only"},
	} {
		t.Run(tc.payload, func(t *testing.T) {
			runOpenAIResponsesWebSocketUsageLogCase(t, openAIResponsesWSUsageLogCase{firstPayload: tc.payload, group: group, firstFrameCloseExpected: true, closeReason: tc.reason})
		})
	}
}

func TestWeightedTokenWebSocketFirstTurnRecordsUsageWhenQueueFull(t *testing.T) {
	for _, mode := range []string{service.OpenAIWSIngressModePassthrough, service.OpenAIWSIngressModeDedicated} {
		t.Run(mode, func(t *testing.T) {
			pool := service.NewUsageRecordWorkerPoolWithOptions(service.UsageRecordWorkerPoolOptions{
				WorkerCount: 1, QueueSize: 1, TaskTimeout: time.Second, OverflowPolicy: "drop", AutoScaleEnabled: false,
			})
			t.Cleanup(pool.Stop)
			started, release := make(chan struct{}), make(chan struct{})
			t.Cleanup(func() { close(release) })
			pool.Submit(func(context.Context) { close(started); <-release })
			<-started
			pool.Submit(func(context.Context) {})
			group := wsAllowlistGroup(false)
			group.SubscriptionType = service.SubscriptionTypeSubscription
			billing := &weightedTokenCyberBillingRepo{commands: make(chan weightedTokenCyberBillingResult, 1)}
			group.TokenQuota = service.TokenQuotaConfig{Enabled: true, BaseModel: "gpt-5.4", TotalTokens: 100, ModelMultipliers: map[string]float64{"gpt-5.4": 1}}
			repo := &weightedTokenWSSubscriptionRepo{subscription: service.UserSubscription{ID: 7, UserID: 1701, GroupID: group.ID, Status: service.SubscriptionStatusActive, TokenQuotaEnabled: true, TokenQuotaTotal: 100}}
			result := runOpenAIResponsesWebSocketUsageLogCase(t, openAIResponsesWSUsageLogCase{
				firstPayload: `{"type":"response.create","model":"gpt-5.4"}`,
				group:        group, subscription: &repo.subscription, subscriptionRepo: repo, ingressMode: mode, usageRecordWorkerPool: pool, usageBillingRepo: billing,
			})
			require.Len(t, result.logs, 1, "paid usage must survive a saturated worker queue")
			select {
			case command := <-billing.commands:
				require.Equal(t, 3.0, command.command.SubscriptionTokens)
			case <-time.After(3 * time.Second):
				t.Fatal("paid usage was not billed")
			}
		})
	}
}

func TestWeightedTokenWebSocketCurrentTurnRetryKeepsFrozenMultiplier(t *testing.T) {
	keyRepo := newWSGroupPricingAPIKeyRepoStub(1)
	keyRepo.group.SubscriptionType = service.SubscriptionTypeSubscription
	keyRepo.group.TokenQuota = service.TokenQuotaConfig{Enabled: true, BaseModel: "baseline", TotalTokens: 100, ModelMultipliers: map[string]float64{"baseline": 1, "gpt-5.4": 1}}
	keyService := newWSGroupPricingAPIKeyService(keyRepo)
	subRepo := &weightedTokenWSSubscriptionRepo{subscription: service.UserSubscription{ID: 7, UserID: 1701, GroupID: 4201, Status: service.SubscriptionStatusActive, TokenQuotaEnabled: true, TokenQuotaTotal: 100}}
	billing := &weightedTokenCyberBillingRepo{commands: make(chan weightedTokenCyberBillingResult, 2)}
	result := runOpenAIResponsesWebSocketUsageLogCase(t, openAIResponsesWSUsageLogCase{
		firstPayload:  `{"type":"response.create","model":"gpt-5.4","input":[{"role":"user","content":"first"}]}`,
		secondPayload: `{"type":"response.create","model":"gpt-5.4","input":[{"role":"user","content":"second"}]}`,
		apiKeyService: keyService, apiKeyCredential: wsGroupPricingKey,
		subscription: &subRepo.subscription, subscriptionRepo: subRepo,
		usageBillingRepo: billing, ingressMode: service.OpenAIWSIngressModeHTTPBridge, upstreamAttempts: 3,
		httpBridgeResponse: func(attempt int, _ []byte, w http.ResponseWriter) {
			ratio := 4.0
			if attempt > 1 {
				ratio = 8
			}
			_ = keyRepo.adminUpdate(keyService, func(_ *service.APIKey, g *service.Group) {
				g.TokenQuota.ModelMultipliers = map[string]float64{"baseline": 1, "gpt-5.4": ratio}
			})
			if attempt == 2 {
				w.WriteHeader(http.StatusTooManyRequests)
				_, _ = w.Write([]byte(`{"error":{"code":"rate_limit_exceeded","message":"try again"}}`))
				return
			}
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = fmt.Fprintf(w, "data: {\"type\":\"response.completed\",\"response\":{\"id\":\"resp_weighted_%d\",\"model\":\"gpt-5.4\",\"output\":[],\"usage\":{\"input_tokens\":8,\"output_tokens\":4}}}\n\n", attempt)
		},
	})
	require.Len(t, result.logs, 2)
	debits := make([]float64, 0, 2)
	for range 2 {
		select {
		case command := <-billing.commands:
			debits = append(debits, command.command.SubscriptionTokens)
		case <-time.After(3 * time.Second):
			t.Fatal("missing token billing command")
		}
	}
	require.ElementsMatch(t, []float64{12, 3}, debits, "retry must keep the second turn's 4x snapshot")
}
