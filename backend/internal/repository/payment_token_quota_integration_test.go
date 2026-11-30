//go:build integration

package repository

import (
	"context"
	"errors"
	"strconv"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentauditlog"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestTokenQuotaPaymentRefundLifecycle(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	ctx = dbent.NewTxContext(ctx, tx)
	u, err := client.User.Create().SetEmail("token-refund@test.com").SetPasswordHash("test").Save(ctx)
	require.NoError(t, err)
	g, err := client.Group.Create().SetName("token-refund").SetSubscriptionType(service.SubscriptionTypeSubscription).SetTokenQuota(service.TokenQuotaConfig{Enabled: true, TotalTokens: 100, BaseModel: "pro", ModelMultipliers: map[string]float64{"pro": 1}}).Save(ctx)
	require.NoError(t, err)
	inst, err := client.PaymentProviderInstance.Create().SetProviderKey(payment.TypeAlipay).SetName("refund").SetConfig("{}").SetSupportedTypes("alipay").SetRefundEnabled(true).Save(ctx)
	require.NoError(t, err)
	order, err := client.PaymentOrder.Create().SetUserID(u.ID).SetUserEmail(u.Email).SetUserName("test").SetAmount(10).SetPayAmount(10).SetFeeRate(0).SetRechargeCode("token-refund-order").SetOutTradeNo("token-refund-order").SetPaymentType(payment.TypeAlipay).SetPaymentTradeNo("").SetClientIP("127.0.0.1").SetSrcHost("test.invalid").SetProviderInstanceID(strconv.FormatInt(inst.ID, 10)).SetOrderType(payment.OrderTypeSubscription).SetStatus(service.OrderStatusCompleted).SetSubscriptionGroupID(g.ID).SetSubscriptionDays(30).SetProviderSnapshot(map[string]any{"subscription_token_quota_total": 100}).SetExpiresAt(time.Now().Add(time.Hour)).Save(ctx)
	require.NoError(t, err)
	repo := NewUserSubscriptionRepository(client).(*userSubscriptionRepository)
	sub, _, err := repo.GrantTokenQuota(ctx, &service.AssignSubscriptionInput{UserID: u.ID, GroupID: g.ID, TokenQuotaAmount: 100}, service.PurchaseSource{Type: service.PurchaseSourcePayment, Reference: strconv.FormatInt(order.ID, 10)})
	require.NoError(t, err)
	_, err = client.UserSubscription.UpdateOneID(sub.ID).SetTokenQuotaUsed(80).Save(ctx)
	require.NoError(t, err)
	svc := service.NewPaymentService(client, nil, nil, nil, nil, nil, nil, nil, nil)
	plan, early, err := svc.PrepareRefund(ctx, order.ID, 10, "test", false, true)
	require.NoError(t, err)
	require.Nil(t, plan)
	require.True(t, early.RequireForce)
	plan, early, err = svc.PrepareRefund(ctx, order.ID, 10, "test", true, true)
	require.NoError(t, err)
	require.Nil(t, early)
	require.NotZero(t, plan.TokenQuotaGrantID)
	require.Zero(t, plan.SubDaysToDeduct)
	result, err := svc.ExecuteRefund(ctx, plan)
	require.NoError(t, err)
	require.True(t, result.Success)
	current, err := repo.GetByID(ctx, sub.ID)
	require.NoError(t, err)
	require.Equal(t, 80.0, current.TokenQuotaTotal)
	require.Equal(t, 80.0, current.TokenQuotaUsed)
	require.Zero(t, current.TokenQuotaRemaining())
	// Returning a failed gateway hold twice restores only the recorded unused 20.
	require.True(t, svc.RollbackRefund(ctx, plan, errors.New("gateway failed")))
	require.True(t, svc.RollbackRefund(ctx, plan, errors.New("gateway failed")))
	current, err = repo.GetByID(ctx, sub.ID)
	require.NoError(t, err)
	require.Equal(t, 100.0, current.TokenQuotaTotal)
	require.Equal(t, 80.0, current.TokenQuotaUsed)
	// Future purchase adds a fresh pack; historical use remains intact.
	sub, _, err = repo.GrantTokenQuota(ctx, &service.AssignSubscriptionInput{UserID: u.ID, GroupID: g.ID, TokenQuotaAmount: 100}, service.PurchaseSource{Type: service.PurchaseSourcePayment, Reference: "refund-followup"})
	require.NoError(t, err)
	require.Equal(t, 120.0, sub.TokenQuotaRemaining())
	// Keep decimal arithmetic through the SQL boundary for large packs and tiny usage.
	_, err = client.PaymentAuditLog.Delete().Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(order.ID, 10))).Exec(ctx)
	require.NoError(t, err)
	_, err = client.ExecContext(ctx, `UPDATE user_subscriptions SET token_quota_total=100000000,token_quota_used=0.00000102 WHERE id=$1`, sub.ID)
	require.NoError(t, err)
	_, err = client.ExecContext(ctx, `UPDATE subscription_token_grants SET amount=100000000 WHERE id=$1`, plan.TokenQuotaGrantID)
	require.NoError(t, err)
	_, err = client.PaymentOrder.UpdateOneID(order.ID).SetStatus(service.OrderStatusCompleted).Save(ctx)
	require.NoError(t, err)
	result, err = svc.ExecuteRefund(ctx, plan)
	require.NoError(t, err)
	require.True(t, result.Success)
	rows, err := client.QueryContext(ctx, `SELECT token_quota_total::text,token_quota_used::text FROM user_subscriptions WHERE id=$1`, sub.ID)
	require.NoError(t, err)
	defer rows.Close()
	require.True(t, rows.Next())
	var exactTotal, exactUsed string
	require.NoError(t, rows.Scan(&exactTotal, &exactUsed))
	require.Equal(t, "0.00000102", exactTotal)
	require.Equal(t, exactUsed, exactTotal)
}
