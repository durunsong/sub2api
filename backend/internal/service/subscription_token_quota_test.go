package service

import (
	"context"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestTokenSubscriptionPermanentAndNeverResets(t *testing.T) {
	past := time.Now().Add(-365 * 24 * time.Hour)
	sub := &UserSubscription{TokenQuotaEnabled: true, TokenQuotaTotal: 100000000, TokenQuotaUsed: 80000000, Status: SubscriptionStatusActive, ExpiresAt: past, DailyWindowStart: &past, WeeklyWindowStart: &past, MonthlyWindowStart: &past}
	require.True(t, sub.IsActive())
	require.False(t, sub.IsExpired())
	require.False(t, sub.NeedsDailyReset())
	require.False(t, sub.NeedsWeeklyReset())
	require.False(t, sub.NeedsMonthlyReset())
	require.Equal(t, 20000000.0, sub.TokenQuotaRemaining())
	svc := &SubscriptionService{now: time.Now}
	maintenance, err := svc.ValidateAndCheckLimits(sub, &Group{})
	require.NoError(t, err)
	require.False(t, maintenance)
	sub.TokenQuotaUsed = 100000000
	_, err = svc.ValidateAndCheckLimits(sub, &Group{})
	require.ErrorIs(t, err, ErrTokenQuotaExhausted)
	sub.TokenQuotaUsed++
	require.Zero(t, sub.TokenQuotaRemaining())
}

type tokenEligibilityRepo struct {
	userSubRepoNoop
	sub *UserSubscription
	err error
}

func (r tokenEligibilityRepo) GetByID(context.Context, int64) (*UserSubscription, error) {
	return r.sub, r.err
}
func TestTokenSubscriptionEligibilityReadsAuthoritativeQuota(t *testing.T) {
	stale := &UserSubscription{ID: 3, UserID: 7, GroupID: 9, TokenQuotaEnabled: true, TokenQuotaTotal: 100, Status: SubscriptionStatusActive}
	current := *stale
	current.TokenQuotaUsed = 100
	svc := &BillingCacheService{subRepo: tokenEligibilityRepo{sub: &current}}
	err := svc.checkSubscriptionEligibility(context.Background(), 7, &Group{ID: 9}, stale)
	require.ErrorIs(t, err, ErrTokenQuotaExhausted)
	current.TokenQuotaUsed = 99.75
	require.NoError(t, svc.checkSubscriptionEligibility(context.Background(), 7, &Group{ID: 9}, stale))
}

type tokenGrantRepo struct {
	userSubRepoNoop
	sub    *UserSubscription
	amount int64
	source PurchaseSource
}

func (r *tokenGrantRepo) GrantTokenQuota(_ context.Context, input *AssignSubscriptionInput, source PurchaseSource) (*UserSubscription, bool, error) {
	r.amount = input.TokenQuotaAmount
	r.source = source
	return r.sub, true, nil
}
func TestTokenSubscriptionAssignmentUsesPackGrant(t *testing.T) {
	repo := &tokenGrantRepo{sub: &UserSubscription{ID: 1, UserID: 7, GroupID: 9, TokenQuotaEnabled: true, TokenQuotaTotal: 200000000}}
	svc := &SubscriptionService{groupRepo: &subscriptionGroupRepoStub{group: &Group{ID: 9, SubscriptionType: SubscriptionTypeSubscription, TokenQuota: TokenQuotaConfig{Enabled: true, TotalTokens: 100000000}}}, userSubRepo: repo}
	source := &PurchaseSource{Type: PurchaseSourcePayment, Reference: "order-1"}
	sub, extended, err := svc.AssignOrExtendSubscription(context.Background(), &AssignSubscriptionInput{UserID: 7, GroupID: 9, PurchaseSource: source})
	require.NoError(t, err)
	require.True(t, extended)
	require.Equal(t, 200000000.0, sub.TokenQuotaTotal)
	require.EqualValues(t, 100000000, repo.amount)
	require.Equal(t, *source, repo.source)
}
