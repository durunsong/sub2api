//go:build integration

package repository

import (
	"context"
	"fmt"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

// Standalone transaction test uses the shared isolated test DB, never deployment configuration.
func TestTokenQuotaGrantLifecycle(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	ctx = dbent.NewTxContext(ctx, tx)
	u, err := client.User.Create().SetEmail("token-lifecycle@test.com").SetPasswordHash("test").Save(ctx)
	require.NoError(t, err)
	g, err := client.Group.Create().SetName("token-lifecycle").SetSubscriptionType(service.SubscriptionTypeSubscription).SetTokenQuota(service.TokenQuotaConfig{Enabled: true, TotalTokens: 100000000, BaseModel: "glm-5.4", ModelMultipliers: map[string]float64{"glm-5.4": 1, "glm-5.3-flash": 4}}).Save(ctx)
	require.NoError(t, err)
	repo := NewUserSubscriptionRepository(client).(*userSubscriptionRepository)
	input := &service.AssignSubscriptionInput{UserID: u.ID, GroupID: g.ID, TokenQuotaAmount: 100000000}
	source := service.PurchaseSource{Type: service.PurchaseSourcePayment, Reference: "token-order-1"}
	sub, reused, err := repo.GrantTokenQuota(ctx, input, source)
	require.NoError(t, err)
	require.False(t, reused)
	require.True(t, sub.IsTokenQuota())
	require.Equal(t, 100000000.0, sub.TokenQuotaTotal)
	_, err = client.UserSubscription.UpdateOneID(sub.ID).SetTokenQuotaUsed(80000000).SetExpiresAt(time.Now().Add(-time.Hour)).Save(ctx)
	require.NoError(t, err)
	sub, reused, err = repo.GrantTokenQuota(ctx, input, source)
	require.NoError(t, err)
	require.True(t, reused)
	require.Equal(t, 20000000.0, sub.TokenQuotaRemaining())
	active, err := repo.GetActiveByUserIDAndGroupID(ctx, u.ID, g.ID)
	require.NoError(t, err)
	require.True(t, active.IsActive())
	source.Reference = "token-order-2"
	sub, _, err = repo.GrantTokenQuota(ctx, input, source)
	require.NoError(t, err)
	require.Equal(t, 200000000.0, sub.TokenQuotaTotal)
	require.Equal(t, 80000000.0, sub.TokenQuotaUsed)
	require.Zero(t, sub.ManualResetCredits)
	count, err := repo.BatchUpdateExpiredStatus(ctx)
	require.NoError(t, err)
	require.Zero(t, count)
	_, err = client.UserSubscription.UpdateOneID(sub.ID).SetTokenQuotaUsed(200000000).Save(ctx)
	require.NoError(t, err)
	items, page, err := repo.List(ctx, pagination.PaginationParams{Page: 1, PageSize: 10}, &u.ID, &g.ID, service.SubscriptionFilterActiveAvailable, "", "", "", false)
	require.NoError(t, err)
	require.Empty(t, items)
	require.Zero(t, page.Total)
}

func TestTokenQuotaConcurrentGrantExactlyOnce(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	u, err := client.User.Create().SetEmail("token-concurrent@test.com").SetPasswordHash("test").Save(ctx)
	require.NoError(t, err)
	g, err := client.Group.Create().SetName("token-concurrent").SetSubscriptionType(service.SubscriptionTypeSubscription).SetTokenQuota(service.TokenQuotaConfig{Enabled: true, TotalTokens: 100, BaseModel: "pro", ModelMultipliers: map[string]float64{"pro": 1}}).Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, err := client.ExecContext(context.Background(), `DELETE FROM subscription_token_grants WHERE user_subscription_id IN (SELECT id FROM user_subscriptions WHERE user_id=$1)`, u.ID)
		require.NoError(t, err)
		_, err = client.ExecContext(context.Background(), `DELETE FROM user_subscriptions WHERE user_id=$1`, u.ID)
		require.NoError(t, err)
		require.NoError(t, client.User.DeleteOneID(u.ID).Exec(context.Background()))
		require.NoError(t, client.Group.DeleteOneID(g.ID).Exec(context.Background()))
	})
	repo := NewUserSubscriptionRepository(client).(*userSubscriptionRepository)
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		go func(i int) {
			_, _, err := repo.GrantTokenQuota(ctx, &service.AssignSubscriptionInput{UserID: u.ID, GroupID: g.ID, TokenQuotaAmount: 100}, service.PurchaseSource{Type: service.PurchaseSourcePayment, Reference: fmt.Sprintf("concurrent-order-%d", i%2)})
			errs <- err
		}(i)
	}
	for i := 0; i < 8; i++ {
		require.NoError(t, <-errs)
	}
	sub, err := repo.GetByUserIDAndGroupID(ctx, u.ID, g.ID)
	require.NoError(t, err)
	require.Equal(t, 200.0, sub.TokenQuotaTotal)
	// A wallet settlement holding the user row must not block a quota top-up.
	walletTx, err := client.Tx(ctx)
	require.NoError(t, err)
	defer walletTx.Rollback()
	_, err = walletTx.User.UpdateOneID(u.ID).AddBalance(1).Save(ctx)
	require.NoError(t, err)
	grantCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	_, _, err = repo.GrantTokenQuota(grantCtx, &service.AssignSubscriptionInput{UserID: u.ID, GroupID: g.ID, TokenQuotaAmount: 100}, service.PurchaseSource{Type: service.PurchaseSourcePayment, Reference: "concurrent-wallet-grant"})
	require.NoError(t, err)
	require.NoError(t, walletTx.Rollback())
	// A stale caller cannot create a term subscription after the group switched mode.
	err = repo.Create(ctx, &service.UserSubscription{UserID: u.ID, GroupID: g.ID, ExpiresAt: time.Now().Add(time.Hour)})
	require.ErrorIs(t, err, service.ErrTokenQuotaOperation)
}

func TestSubscriptionModelTokensPostgres(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	f := newBatchBillingFixture(t, client, 0)
	other := newBatchBillingFixture(t, client, 0)
	_, err := integrationDB.ExecContext(ctx, `INSERT INTO usage_logs
		(user_id,api_key_id,account_id,subscription_id,billing_type,model,requested_model,input_tokens,output_tokens,cache_read_tokens,cache_creation_tokens) VALUES
		($1,$2,$3,$4,1,'internal',' flash ',10,20,30,40),
		($1,$2,$3,$4,1,'internal','flash',1,2,3,4),
		($1,$2,$3,$4,1,'base',NULL,5,0,0,0),
		($1,$2,$3,$4,0,'base','base',999,0,0,0),
		($1,$2,$3,$4,1,'failed','failed',0,0,0,0),
		($5,$6,$7,$8,1,'private','private',999,0,0,0)`,
		f.userID, f.keyA, f.accountP, f.subscriptionID, other.userID, other.keyA, other.accountP, other.subscriptionID)
	require.NoError(t, err)
	repo := NewUserSubscriptionRepository(client).(service.SubscriptionModelTokenRepository)
	got, err := repo.ListSubscriptionModelTokens(ctx, f.userID, []int64{f.subscriptionID, other.subscriptionID})
	require.NoError(t, err)
	require.Equal(t, map[int64]map[string]int64{f.subscriptionID: {"flash": 110, "base": 5}}, got)
	got, err = repo.ListSubscriptionModelTokens(ctx, f.userID, []int64{other.subscriptionID})
	require.NoError(t, err)
	require.Empty(t, got)
}
