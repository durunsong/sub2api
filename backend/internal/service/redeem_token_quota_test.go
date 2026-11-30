package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestRedeemReductionRejectsPermanentTokenSubscription(t *testing.T) {
	sub := UserSubscription{ID: 7, UserID: 11, GroupID: 13, TokenQuotaEnabled: true, TokenQuotaTotal: 100, ExpiresAt: time.Now().AddDate(0, 0, 20), Status: SubscriptionStatusActive}
	repo := &lockingRenewalRepo{stale: sub, current: sub}
	svc := &RedeemService{subscriptionService: NewSubscriptionService(nil, repo, nil, nil, nil)}
	require.ErrorIs(t, svc.reduceOrCancelSubscription(context.Background(), 11, 13, 1, "deduct"), ErrTokenQuotaOperation)
	require.Equal(t, sub, repo.current)
}
