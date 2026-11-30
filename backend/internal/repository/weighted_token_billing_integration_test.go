//go:build integration

package repository

import (
	"context"
	"fmt"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestWeightedTokenBillingAtomicDedupBatchAndCap(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	f := newBatchBillingFixture(t, client, 10)
	repo := NewUsageBillingRepository(client, integrationDB)
	_, err := integrationDB.ExecContext(ctx, `UPDATE user_subscriptions SET token_quota_enabled=true, token_quota_total=100000000, token_quota_used=80000000 WHERE id=$1`, f.subscriptionID)
	require.NoError(t, err)
	command := func(suffix string, raw int, debit float64) *service.UsageBillingCommand {
		return &service.UsageBillingCommand{RequestID: fmt.Sprintf("weighted-%d-%s", f.userID, suffix), APIKeyID: f.keyA, UserID: f.userID, SubscriptionID: &f.subscriptionID, InputTokens: raw, SubscriptionTokens: debit}
	}
	one := command("one", 40000000, 10000000)
	for attempt := 0; attempt < 2; attempt++ {
		res, err := repo.Apply(ctx, one)
		require.NoError(t, err)
		require.Equal(t, attempt == 0, res.Applied)
	}
	cmds := []*service.UsageBillingCommand{command("two", 40000000, 10000000), command("three", 1, .25)}
	for attempt := 0; attempt < 2; attempt++ {
		outcomes, err := repo.ApplyBatch(ctx, cmds)
		require.NoError(t, err)
		for _, outcome := range outcomes {
			require.NoError(t, outcome.Err)
			require.Equal(t, attempt == 0, outcome.Result.Applied)
		}
	}
	var used float64
	var raw int64
	require.NoError(t, integrationDB.QueryRowContext(ctx, `SELECT token_quota_used,monthly_usage_tokens FROM user_subscriptions WHERE id=$1`, f.subscriptionID).Scan(&used, &raw))
	require.Equal(t, 100000000.0, used)
	require.Equal(t, int64(80000001), raw)
	_, err = integrationDB.ExecContext(ctx, `UPDATE user_subscriptions SET token_quota_total=token_quota_total+100 WHERE id=$1`, f.subscriptionID)
	require.NoError(t, err)
	_, err = repo.Apply(ctx, command("fraction", 1, .33333334))
	require.NoError(t, err)
	var remaining float64
	require.NoError(t, integrationDB.QueryRowContext(ctx, `SELECT token_quota_total-token_quota_used FROM user_subscriptions WHERE id=$1`, f.subscriptionID).Scan(&remaining))
	require.InDelta(t, 99.66666666, remaining, .00000001)
	conflict := *one
	conflict.SubscriptionTokens = 1
	conflict.RequestFingerprint = ""
	_, err = repo.Apply(ctx, &conflict)
	require.ErrorIs(t, err, service.ErrUsageBillingRequestConflict)
}
