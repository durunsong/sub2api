//go:build integration

package repository

import (
	"context"
	"strconv"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type campaignSettings struct {
	service.SettingRepository
	values map[string]string
}

func (s campaignSettings) GetMultiple(context.Context, []string) (map[string]string, error) {
	return s.values, nil
}

func TestRechargeCampaignLifecycle(t *testing.T) {
	ctx := context.Background()
	db := testEntClient(t)
	users := NewUserRepository(db, integrationDB)
	redeem := service.NewRedeemService(NewRedeemCodeRepository(db), users, nil, nil, nil, db, nil, nil)
	settings := map[string]string{service.SettingBalanceRechargeMult: "5", service.SettingPaymentEnabled: "true"}
	cfg := service.NewPaymentConfigService(db, campaignSettings{values: settings}, nil)
	svc := service.NewPaymentService(db, nil, nil, redeem, nil, cfg, users, nil, nil)
	u := mustCreateUser(t, db, &service.User{})
	g := mustCreateGroup(t, db, &service.Group{Name: uuid.NewString()})
	key := mustCreateApiKey(t, db, &service.APIKey{UserID: u.ID, GroupID: &g.ID})
	admin, err := svc.AdminCampaign(ctx)
	require.NoError(t, err)
	require.Zero(t, admin.Config.Revision)
	c := *admin.Config
	c.Start = time.Now().Add(-time.Hour)
	c.End = time.Now().Add(time.Hour)
	c.Budget = 2950
	c.Groups = []int64{g.ID}
	draft, err := svc.SaveRechargeCampaign(ctx, c)
	require.NoError(t, err)
	require.False(t, draft.Locked)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM recharge_campaign_spends WHERE order_id IN (SELECT order_id FROM recharge_campaign_orders WHERE campaign=$1)`,
			`DELETE FROM recharge_campaign_orders WHERE campaign=$1`,
			`DELETE FROM recharge_campaign_budgets WHERE campaign=$1`,
			`DELETE FROM recharge_campaign_versions WHERE campaign=$1`,
		} {
			_, err := integrationDB.ExecContext(ctx, q, draft.Campaign)
			require.NoError(t, err)
		}
	})
	draft.Enabled = true
	saved, err := svc.SaveRechargeCampaign(ctx, draft)
	require.NoError(t, err)
	_, err = svc.SaveRechargeCampaign(ctx, c)
	require.Error(t, err)
	invalid := saved
	invalid.Days++
	_, err = svc.SaveRechargeCampaign(ctx, invalid)
	require.Error(t, err)
	pay := func(u *service.User, fen int64, credit float64) *dbent.PaymentOrder {
		o, e := db.PaymentOrder.Create().
			SetUserID(u.ID).SetUserEmail(u.Email).SetUserName("test").
			SetAmount(credit).SetPayAmount(float64(fen) / 100).SetFeeRate(0).
			SetRechargeCode(uuid.NewString()[:24]).SetOutTradeNo(uuid.NewString()).
			SetPaymentType("alipay").SetPaymentTradeNo("").SetOrderType("balance").
			SetStatus(service.OrderStatusPaid).SetPaidAt(time.Now()).SetExpiresAt(c.End).
			SetClientIP("127.0.0.1").SetSrcHost("example.com").
			SetProviderSnapshot(map[string]any{"campaign_multiplier": "5", "campaign_principal_fen": strconv.FormatInt(fen, 10)}).
			Save(ctx)
		require.NoError(t, e)
		require.NoError(t, svc.ExecuteBalanceFulfillment(ctx, o.ID))
		require.NoError(t, svc.ExecuteBalanceFulfillment(ctx, o.ID))
		return o
	}
	first := pay(u, 50000, 2675)
	second := pay(u, 100000, 5400)
	view := func() service.CampaignView {
		v, e := svc.UserCampaign(ctx, u.ID, true)
		require.NoError(t, e)
		return v
	}
	settings[service.SettingPaymentEnabled] = "false"
	assert.Equal(t, "incompatible", view().State)
	settings[service.SettingPaymentEnabled] = "true"
	settings[service.SettingBalancePayDisabled] = "true"
	assert.Equal(t, "incompatible", view().State)
	settings[service.SettingBalancePayDisabled] = "false"
	require.Equal(t, 1940., view().Granted)
	require.EqualValues(t, 150000, view().Principal)
	summary, err := svc.UserCampaign(ctx, u.ID, false)
	require.NoError(t, err)
	require.True(t, summary.HasHistory)
	require.WithinDuration(t, time.Now(), summary.ServerNow, 3*time.Second)
	require.Equal(t, "距结束", summary.Config.EndLabel)
	require.Empty(t, summary.Orders)
	require.Zero(t, summary.Config.Budget)
	require.EqualValues(t, 194000, summary.Credits[1000])
	receipts, err := svc.CampaignReceipts(ctx, []*dbent.PaymentOrder{first, second})
	require.NoError(t, err)
	require.Equal(t, 940., receipts[first.ID].Granted)
	require.Equal(t, 1000., receipts[second.ID].Granted)
	user, err := users.GetByID(ctx, u.ID)
	require.NoError(t, err)
	require.Equal(t, 8075., user.Balance)
	refund := func(o *dbent.PaymentOrder) error {
		_, e := svc.ExecuteRefund(ctx, &service.RefundPlan{Order: o, OrderID: o.ID, RefundAmount: o.Amount, GatewayAmount: o.PayAmount, Reason: "integration"})
		return e
	}
	require.NoError(t, refund(second))
	require.Equal(t, 940., view().Available)
	third := pay(u, 50000, 2675)
	require.Equal(t, 1940., view().Available)
	other := mustCreateUser(t, db, &service.User{})
	otherView, err := svc.UserCampaign(ctx, other.ID, true)
	require.NoError(t, err)
	require.Zero(t, otherView.Principal)
	require.JSONEq(t, `[]`, string(otherView.Orders))
	require.Equal(t, "exhausted", otherView.State, "remaining $10 cannot fund the first $25 tier")
	unfunded := pay(other, 2000, 103)
	otherView, err = svc.UserCampaign(ctx, other.ID, true)
	require.NoError(t, err)
	require.Zero(t, otherView.Granted)
	require.Equal(t, 25., otherView.Withheld)
	_, err = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_budgets SET issued=2950 WHERE campaign=$1`, saved.Campaign)
	require.NoError(t, err)
	assert.Equal(t, "exhausted", view().State, "even users at the cap stop counting down")
	// The winning partial refund has reached the gateway but has not yet finalized.
	_, err = db.PaymentOrder.UpdateOneID(unfunded.ID).SetStatus(service.OrderStatusRefunding).SetRefundAmount(51.5).Save(ctx)
	require.NoError(t, err)
	_, err = db.PaymentAuditLog.Create().SetOrderID(strconv.FormatInt(unfunded.ID, 10)).SetAction("REFUND_GATEWAY_SUCCEEDED").SetDetail("{}").SetOperator("admin").Save(ctx)
	require.NoError(t, err)
	assert.Error(t, refund(unfunded), "a concurrent full refund must not replace the partial claim")
	_, err = svc.QueryAndFinalizeRefund(ctx, unfunded.ID)
	require.NoError(t, err)
	otherView, err = svc.UserCampaign(ctx, other.ID, false)
	require.NoError(t, err)
	require.EqualValues(t, 1000, otherView.Principal)
	saved.Enabled = false
	_, err = svc.SaveRechargeCampaign(ctx, saved)
	require.NoError(t, err)
	pay(u, 50000, 2675)
	require.EqualValues(t, 100000, view().Principal)
	repo := NewUsageBillingRepository(db, integrationDB)
	req := func(group int64) *service.UsageBillingCommand {
		return &service.UsageBillingCommand{UserID: u.ID, APIKeyID: key.ID, RequestID: uuid.NewString(), BalanceCost: 100, CampaignGroupID: group}
	}
	// Current group access is rechecked even when a cached gateway command is eligible.
	_, err = db.User.UpdateOneID(u.ID).SetRestrictPublicGroups(true).Save(ctx)
	require.NoError(t, err)
	assert.Zero(t, view().Available, "revoked group access must hide spendable funds")
	assert.Nil(t, view().NextExpiry)
	r, err := repo.Apply(ctx, req(g.ID))
	require.NoError(t, err)
	require.Equal(t, 100., r.BalanceCharged)
	_, err = db.User.UpdateOneID(u.ID).SetRestrictPublicGroups(false).Save(ctx)
	require.NoError(t, err)
	cmd := req(g.ID)
	r, err = repo.Apply(ctx, cmd)
	require.NoError(t, err)
	require.Equal(t, 70., r.BalanceCharged)
	r, err = repo.Apply(ctx, cmd)
	require.NoError(t, err)
	require.False(t, r.Applied)
	batch, err := repo.ApplyBatch(ctx, []*service.UsageBillingCommand{req(g.ID), req(g.ID + 1000)})
	require.NoError(t, err)
	require.Equal(t, 70., batch[0].Result.BalanceCharged)
	require.Equal(t, 100., batch[1].Result.BalanceCharged)
	require.Equal(t, 60., view().Used)
	usage := service.NewUsageService(nil, users, db, nil)
	charges, err := usage.CampaignCharges(ctx, []service.UsageLog{
		{UserID: other.ID, APIKeyID: key.ID, RequestID: cmd.RequestID},
		{UserID: u.ID, APIKeyID: key.ID, RequestID: cmd.RequestID},
	})
	require.NoError(t, err)
	require.Nil(t, charges[0])
	require.Equal(t, 30., charges[1].Gift)
	require.Equal(t, 70., charges[1].Balance)
	require.NotNil(t, view().NextExpiry)
	require.Equal(t, 1880., view().Available)
	require.NoError(t, refund(first))
	require.Equal(t, 880., view().Available)
	require.ErrorContains(t, refund(third), "人工审核")
	current, err := db.PaymentOrder.Get(ctx, third.ID)
	require.NoError(t, err)
	require.Equal(t, service.OrderStatusCompleted, current.Status)
	_, err = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_orders SET expires_at=now() WHERE user_id=$1`, u.ID)
	require.NoError(t, err)
	r, err = repo.Apply(ctx, req(g.ID))
	require.NoError(t, err)
	require.Equal(t, 100., r.BalanceCharged)
	require.Zero(t, view().Available)
	require.Equal(t, 880., view().Expired)
	_, err = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_orders SET expires_at=now()+interval '1 day' WHERE user_id=$1`, u.ID)
	require.NoError(t, err)
	// Two concurrent requests must not both spend the same remaining $880.
	type charge struct {
		amount float64
		err    error
	}
	ch := make(chan charge, 2)
	for range 2 {
		go func() {
			cmd := req(g.ID)
			cmd.BalanceCost = 2000
			result, e := repo.Apply(ctx, cmd)
			if e != nil {
				ch <- charge{err: e}
				return
			}
			ch <- charge{amount: result.BalanceCharged}
		}()
	}
	a, b := <-ch, <-ch
	require.NoError(t, a.err)
	require.NoError(t, b.err)
	require.Equal(t, 3120., a.amount+b.amount)
	require.Zero(t, view().Available)
}
