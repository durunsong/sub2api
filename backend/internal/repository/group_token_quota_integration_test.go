//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestGroupTokenQuotaPersistenceAndAuthProjection(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newGroupRepositoryWithSQL(client, tx)
	cfg := service.TokenQuotaConfig{Enabled: true, TotalTokens: 100000000, BaseModel: "gemini-pro", ModelMultipliers: map[string]float64{"gemini-pro": 1, "gemini-flash": 4}}
	group := &service.Group{Name: "weighted-token-config", Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeSubscription, TokenQuota: cfg}
	require.NoError(t, repo.Create(ctx, group))
	got, err := repo.GetByIDLite(ctx, group.ID)
	require.NoError(t, err)
	require.Equal(t, cfg, got.TokenQuota)
	user := mustCreateUser(t, client, &service.User{Email: "weighted-token-auth@example.com", Concurrency: 5})
	key, err := client.APIKey.Create().SetUserID(user.ID).SetGroupID(group.ID).SetKey("weighted-token-auth-projection").SetName("token-auth").Save(ctx)
	require.NoError(t, err)
	apiKeys := NewAPIKeyRepository(client, integrationDB)
	authed, err := apiKeys.GetByKeyForAuth(ctx, key.Key)
	require.NoError(t, err)
	require.Equal(t, cfg, authed.Group.TokenQuota)
	got.TokenQuota.TotalTokens = 200000000
	require.NoError(t, repo.Update(ctx, got))
	reloaded, err := repo.GetByID(ctx, group.ID)
	require.NoError(t, err)
	require.Equal(t, int64(200000000), reloaded.TokenQuota.TotalTokens)
}

func TestGroupTokenQuotaIdentityIncludesDeletedSubscriptions(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newGroupRepositoryWithSQL(client, tx)
	group := &service.Group{Name: "weighted-token-immutable", Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeSubscription, TokenQuota: service.TokenQuotaConfig{Enabled: true, TotalTokens: 100, BaseModel: "pro", ModelMultipliers: map[string]float64{"pro": 1}}}
	require.NoError(t, repo.Create(ctx, group))
	user := mustCreateUser(t, client, &service.User{Email: "weighted-token-deleted@example.com", Concurrency: 5})
	_, err := client.UserSubscription.Create().SetUserID(user.ID).SetGroupID(group.ID).SetStartsAt(time.Now()).SetExpiresAt(time.Now()).SetDeletedAt(time.Now()).Save(ctx)
	require.NoError(t, err)
	exists, err := repo.HasSubscriptions(ctx, group.ID)
	require.NoError(t, err)
	require.True(t, exists)
	group.TokenQuota.BaseModel = "pro-next"
	group.TokenQuota.ModelMultipliers = map[string]float64{"pro": 1, "pro-next": 1}
	require.NoError(t, repo.Update(ctx, group))
	reloaded, err := repo.GetByID(ctx, group.ID)
	require.NoError(t, err)
	require.Equal(t, "pro-next", reloaded.TokenQuota.BaseModel)
	group.TokenQuota.Enabled = false
	require.ErrorContains(t, repo.Update(ctx, group), "cannot change")
	reloaded, err = repo.GetByID(ctx, group.ID)
	require.NoError(t, err)
	require.True(t, reloaded.TokenQuota.Enabled)
}

func TestGroupTokenQuotaIdentityLockedByOrders(t *testing.T) {
	for _, status := range []string{service.OrderStatusPending, service.OrderStatusPaid, service.OrderStatusExpired, service.OrderStatusCancelled, service.OrderStatusFailed} {
		t.Run(status, func(t *testing.T) {
			ctx := context.Background()
			tx := testEntTx(t)
			client := tx.Client()
			repo := newGroupRepositoryWithSQL(client, tx)
			group := &service.Group{Name: "weighted-order-" + status, Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeSubscription}
			require.NoError(t, repo.Create(ctx, group))
			user := mustCreateUser(t, client, &service.User{Email: "weighted-order@example.com", Concurrency: 5})
			_, err := client.PaymentOrder.Create().SetUserID(user.ID).SetUserEmail(user.Email).SetUserName("quota").SetAmount(10).SetPayAmount(10).SetRechargeCode("weighted-order-" + status).SetOutTradeNo("weighted-order-" + status).SetPaymentType("stripe").SetPaymentTradeNo("").SetOrderType("subscription").SetSubscriptionGroupID(group.ID).SetStatus(status).SetExpiresAt(time.Now()).SetClientIP("127.0.0.1").SetSrcHost("example.com").Save(ctx)
			require.NoError(t, err)
			group.TokenQuota = service.TokenQuotaConfig{Enabled: true, TotalTokens: 100, BaseModel: "pro", ModelMultipliers: map[string]float64{"pro": 1}}
			err = repo.Update(ctx, group)
			require.ErrorContains(t, err, "cannot change")
		})
	}
}

func TestLegacySubscriptionTokenQuotaDefaults(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	group := mustCreateGroup(t, client, &service.Group{Name: "legacy-token-default", Platform: service.PlatformGemini})
	require.False(t, group.TokenQuota.Enabled)
	user := mustCreateUser(t, client, &service.User{Email: "legacy-token-default@example.com", Concurrency: 5})
	sub, err := client.UserSubscription.Create().SetUserID(user.ID).SetGroupID(group.ID).SetStartsAt(time.Now()).SetExpiresAt(time.Now().Add(time.Hour)).Save(ctx)
	require.NoError(t, err)
	require.False(t, sub.TokenQuotaEnabled)
	require.Zero(t, sub.TokenQuotaTotal)
	require.Zero(t, sub.TokenQuotaUsed)
}

func TestResetCardVoucherLocksGroupSubscriptionMode(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	groups := newGroupRepositoryWithSQL(client, tx)
	g := &service.Group{Name: "reset-card-mode-lock", Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeSubscription}
	require.NoError(t, groups.Create(ctx, g))
	codes := NewRedeemCodeRepository(client)
	redeemCode := &service.RedeemCode{Code: "reset-card-mode-lock-code", Type: service.RedeemTypeResetCard, GroupID: &g.ID, ValidityDays: 30, Status: service.StatusUnused}
	require.NoError(t, codes.Create(ctx, redeemCode))
	require.True(t, redeemCode.GroupID != nil)
	g.TokenQuota = service.TokenQuotaConfig{Enabled: true, TotalTokens: 100, BaseModel: "pro", ModelMultipliers: map[string]float64{"pro": 1}}
	require.ErrorContains(t, groups.Update(ctx, g), "cannot change")
}

func TestTokenQuotaRedeemIssuanceSnapshotsAndLocksGroup(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	groups := newGroupRepositoryWithSQL(client, tx)
	g := &service.Group{Name: "quota-redeem", Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeSubscription, TokenQuota: service.TokenQuotaConfig{Enabled: true, TotalTokens: 1000000000000, BaseModel: "pro", ModelMultipliers: map[string]float64{"pro": 1}}}
	require.NoError(t, groups.Create(ctx, g))
	repo := &redeemCodeRepository{client: client}
	code := &service.RedeemCode{Code: "quota-issue", Type: service.RedeemTypeSubscription, GroupID: &g.ID, Status: service.StatusUnused, ValidityDays: 30}
	require.NoError(t, repo.Create(ctx, code))
	require.Equal(t, 1e12, code.Value)
	g.TokenQuota.TotalTokens = 200
	require.NoError(t, groups.Update(ctx, g))
	saved, err := repo.GetByID(ctx, code.ID)
	require.NoError(t, err)
	require.Equal(t, 1e12, saved.Value)
	require.True(t, saved.Group.TokenQuota.Enabled)
	g.TokenQuota.Enabled = false
	require.ErrorContains(t, groups.Update(ctx, g), "cannot change")
}

func TestTokenQuotaRedeemPreservesLegacyValidityValidation(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	groups := newGroupRepositoryWithSQL(client, tx)
	g := &service.Group{Name: "legacy-redeem-days", Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeSubscription}
	require.NoError(t, groups.Create(ctx, g))
	repo := &redeemCodeRepository{client: client}
	code := &service.RedeemCode{Code: "legacy-redeem-zero", Type: service.RedeemTypeSubscription, GroupID: &g.ID, Status: service.StatusUnused}
	require.ErrorContains(t, repo.Create(ctx, code), "validity_days must not be zero")
	code.ValidityDays = -7
	require.NoError(t, repo.Create(ctx, code))
	saved, err := repo.GetByID(ctx, code.ID)
	require.NoError(t, err)
	require.Equal(t, -7, saved.ValidityDays)
}

func TestTokenQuotaRedeemUsesIssuedAmountAndRejectsReplay(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	groups := newGroupRepositoryWithSQL(client, integrationDB)
	g := &service.Group{Name: "quota-redeem-lifecycle", Platform: service.PlatformGemini, Status: service.StatusActive, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeSubscription, TokenQuota: service.TokenQuotaConfig{Enabled: true, TotalTokens: 100, BaseModel: "pro", ModelMultipliers: map[string]float64{"pro": 1}}}
	require.NoError(t, groups.Create(ctx, g))
	u := mustCreateUser(t, client, &service.User{Email: "quota-redeem-lifecycle@example.com", Concurrency: 5})
	codes := NewRedeemCodeRepository(client)
	subs := NewUserSubscriptionRepository(client)
	subscriptionSvc := service.NewSubscriptionService(groups, subs, nil, client, nil)
	redeemSvc := service.NewRedeemService(codes, NewUserRepository(client, integrationDB), subscriptionSvc, nil, nil, client, nil, nil)
	t.Cleanup(func() {
		_, _ = integrationDB.ExecContext(ctx, `DELETE FROM subscription_token_grants WHERE user_subscription_id IN (SELECT id FROM user_subscriptions WHERE user_id=$1)`, u.ID)
		_, _ = integrationDB.ExecContext(ctx, `DELETE FROM redeem_codes WHERE group_id=$1`, g.ID)
		_, _ = integrationDB.ExecContext(ctx, `DELETE FROM user_subscriptions WHERE user_id=$1`, u.ID)
		_, _ = integrationDB.ExecContext(ctx, `DELETE FROM users WHERE id=$1`, u.ID)
		_, _ = integrationDB.ExecContext(ctx, `DELETE FROM scheduler_outbox WHERE group_id=$1`, g.ID)
		_, _ = integrationDB.ExecContext(ctx, `DELETE FROM groups WHERE id=$1`, g.ID)
	})
	code := &service.RedeemCode{Code: "quota-life-1", Type: service.RedeemTypeSubscription, GroupID: &g.ID, Status: service.StatusUnused, ValidityDays: 30}
	require.NoError(t, redeemSvc.CreateCode(ctx, code))
	g.TokenQuota.TotalTokens = 200
	require.NoError(t, groups.Update(ctx, g))
	used, err := redeemSvc.Redeem(ctx, u.ID, code.Code)
	require.NoError(t, err)
	require.Equal(t, 100.0, used.Value)
	require.True(t, used.Group.TokenQuota.Enabled)
	sub, err := subs.GetByUserIDAndGroupID(ctx, u.ID, g.ID)
	require.NoError(t, err)
	require.Equal(t, 100.0, sub.TokenQuotaTotal)
	_, err = redeemSvc.Redeem(ctx, u.ID, code.Code)
	require.ErrorIs(t, err, service.ErrRedeemCodeUsed)
	second := &service.RedeemCode{Code: "quota-life-2", Type: service.RedeemTypeSubscription, GroupID: &g.ID, Status: service.StatusUnused}
	require.NoError(t, redeemSvc.CreateCode(ctx, second))
	require.Equal(t, 200.0, second.Value)
	_, err = redeemSvc.Redeem(ctx, u.ID, second.Code)
	require.NoError(t, err)
	sub, err = subs.GetByUserIDAndGroupID(ctx, u.ID, g.ID)
	require.NoError(t, err)
	require.Equal(t, 300.0, sub.TokenQuotaTotal)
	require.Zero(t, sub.ManualResetCredits)
	negative := &service.RedeemCode{Code: "quota-life-neg", Type: service.RedeemTypeSubscription, GroupID: &g.ID, Status: service.StatusUnused, Value: -1, ValidityDays: -1}
	require.ErrorIs(t, redeemSvc.CreateCode(ctx, negative), service.ErrTokenQuotaOperation)
}
