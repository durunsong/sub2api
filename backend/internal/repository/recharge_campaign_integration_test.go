//go:build integration

package repository

import (
	"context"
	"strconv"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/payment"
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
	c.Budget = 3130
	c.Groups = []int64{g.ID}
	draft, err := svc.SaveRechargeCampaign(ctx, c)
	require.NoError(t, err)
	require.False(t, draft.Locked)
	cleanupCampaign := func(id int64) {
		for _, q := range []string{
			`DELETE FROM recharge_campaign_spends WHERE order_id IN (SELECT order_id FROM recharge_campaign_orders WHERE campaign=$1)`,
			`DELETE FROM recharge_campaign_orders WHERE campaign=$1`,
			`DELETE FROM recharge_campaign_budgets WHERE campaign=$1`,
			`DELETE FROM recharge_campaign_versions WHERE campaign=$1`,
		} {
			_, err := integrationDB.ExecContext(ctx, q, id)
			require.NoError(t, err)
		}
	}
	t.Cleanup(func() { cleanupCampaign(draft.Campaign) })
	draft.Enabled = true
	saved, err := svc.SaveRechargeCampaign(ctx, draft)
	require.NoError(t, err)
	_, err = svc.SaveRechargeCampaign(ctx, c)
	require.Error(t, err)
	invalid := saved
	invalid.Start = invalid.Start.Add(-time.Minute)
	_, err = svc.SaveRechargeCampaign(ctx, invalid)
	require.Error(t, err)
	pending := func(u *service.User, fen int64, credit float64) *dbent.PaymentOrder {
		o, e := db.PaymentOrder.Create().
			SetUserID(u.ID).SetUserEmail(u.Email).SetUserName("test").
			SetAmount(credit).SetPayAmount(float64(fen) / 100).SetFeeRate(0).
			SetRechargeCode(uuid.NewString()[:24]).SetOutTradeNo(uuid.NewString()).
			SetPaymentType("alipay").SetPaymentTradeNo("").SetOrderType("balance").
			SetStatus(service.OrderStatusPending).SetExpiresAt(c.End).
			SetClientIP("127.0.0.1").SetSrcHost("example.com").
			SetProviderSnapshot(map[string]any{"campaign_multiplier": "5", "campaign_principal_fen": strconv.FormatInt(fen, 10)}).
			Save(ctx)
		require.NoError(t, e)
		return o
	}
	pay := func(u *service.User, fen int64, credit float64) *dbent.PaymentOrder {
		o := pending(u, fen, credit)
		// Leave TradeNo empty so refunds use the local, gateway-free fixture path.
		n := &payment.PaymentNotification{OrderID: o.OutTradeNo, Amount: o.PayAmount, Status: payment.NotificationStatusSuccess}
		require.NoError(t, svc.HandlePaymentNotification(ctx, n, "alipay"))
		require.NoError(t, svc.HandlePaymentNotification(ctx, n, "alipay"))
		require.NoError(t, svc.ExecuteBalanceFulfillment(ctx, o.ID))
		completed, e := db.PaymentOrder.Get(ctx, o.ID)
		require.NoError(t, e)
		require.Equal(t, service.OrderStatusCompleted, completed.Status)
		return completed
	}
	saved.Days++
	saved, err = svc.SaveRechargeCampaign(ctx, saved)
	require.NoError(t, err, "active rules should be editable")
	first := pay(u, 50000, 2675)
	second := pay(u, 100000, 5400)
	sample := mustCreateUser(t, db, &service.User{})
	sampleKey := mustCreateApiKey(t, db, &service.APIKey{UserID: sample.ID, GroupID: &g.ID})
	// Partial refund: $90 originally granted, $65 revoked, $25 still usable.
	partial := pay(sample, 6000, 309)
	_, err = svc.ExecuteRefund(ctx, &service.RefundPlan{Order: partial, OrderID: partial.ID, RefundAmount: 206,
		GatewayAmount: 40, Reason: "integration", DeductBalance: true, DeductionType: "balance", BalanceToDeduct: 206})
	require.NoError(t, err)
	partialView, err := svc.UserCampaign(ctx, sample.ID, false)
	require.NoError(t, err)
	require.Equal(t, 65., partialView.Revoked)
	require.Equal(t, 25., partialView.Available)
	multi := mustCreateUser(t, db, &service.User{})
	multiKey := mustCreateApiKey(t, db, &service.APIKey{UserID: multi.ID, GroupID: &g.ID})
	pay(multi, 2000, 103)
	pay(multi, 4000, 206)
	view := func() service.CampaignView {
		v, e := svc.UserCampaign(ctx, u.ID, true)
		require.NoError(t, e)
		return v
	}
	settings[service.SettingPaymentEnabled] = "false"
	assert.Equal(t, "incompatible", view().State)
	assert.Nil(t, view().Config)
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
	invalid = saved
	invalid.Budget = 3000
	_, err = svc.SaveRechargeCampaign(ctx, invalid)
	require.ErrorContains(t, err, "累计已发放")
	invalid = saved
	invalid.Groups = []int64{-1}
	_, err = svc.SaveRechargeCampaign(ctx, invalid)
	require.ErrorContains(t, err, "普通余额分组")
	_, err = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_budgets SET issued=3130 WHERE campaign=$1`, saved.Campaign)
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
	saved, err = svc.SaveRechargeCampaign(ctx, saved)
	require.NoError(t, err)
	paused := view()
	require.Nil(t, paused.Config)
	require.Empty(t, paused.Credits)
	require.True(t, paused.HasHistory)
	require.NotEmpty(t, paused.Orders)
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
	blocked := req(g.ID)
	r, err := repo.Apply(ctx, blocked)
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
	media := req(0)
	media.Model, media.ImageCount = "image", 1
	_, err = repo.Apply(ctx, media)
	require.NoError(t, err)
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
	check := func(cmd *service.UsageBillingCommand, gift, balance float64, reason string) {
		t.Helper()
		got, e := usage.CampaignCharges(ctx, []service.UsageLog{{UserID: u.ID, APIKeyID: key.ID, RequestID: cmd.RequestID}})
		require.NoError(t, e)
		require.NotNil(t, got[0])
		require.Equal(t, gift, got[0].Gift)
		require.Equal(t, balance, got[0].Balance)
		require.Equal(t, c.Name, got[0].Name)
		require.Equal(t, reason, got[0].Reason)
	}
	check(cmd, 30, 70, "")
	check(blocked, 0, 100, "group")
	check(media, 0, 100, "unsupported")
	// The statement lists each actual movement; failed/deduplicated charges are not spends.
	require.Equal(t, 60., view().TodayUsed)
	ledger := func(uid int64, q service.CampaignLedgerFilter) service.CampaignLedgerPage {
		t.Helper()
		result, e := svc.CampaignLedger(ctx, uid, q)
		require.NoError(t, e)
		return result
	}
	q := service.CampaignLedgerFilter{Page: 1, PageSize: 1}
	all := ledger(u.ID, q)
	require.EqualValues(t, 5, all.Total)
	require.Len(t, all.Items, 1)
	require.Equal(t, "spend", all.Items[0].Kind)
	require.Equal(t, 30., all.Items[0].Amount)
	require.Equal(t, c.Name, all.Items[0].Name)
	require.Zero(t, ledger(other.ID, q).Total)
	q.Kind = "spend"
	q.Page = 2
	spends := ledger(u.ID, q)
	require.EqualValues(t, 2, spends.Total)
	require.Equal(t, cmd.RequestID, spends.Items[0].RequestID)
	q.Page = 1
	q.Kind = "grant"
	q.PageSize = 10
	grants := ledger(u.ID, q)
	require.EqualValues(t, 3, grants.Total)
	require.Equal(t, 940., grants.Items[2].Amount)
	_, err = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_orders SET created_at='2026-01-01T16:00:00Z' WHERE order_id=$1`, first.ID)
	require.NoError(t, err)
	q.Start, q.End = "2026-01-01", "2026-01-01"
	require.Zero(t, ledger(u.ID, q).Total)
	q.Start, q.End = "2026-01-02", "2026-01-02"
	require.EqualValues(t, 1, ledger(u.ID, q).Total)
	q.Start = "2026-01-03"
	_, err = svc.CampaignLedger(ctx, u.ID, q)
	require.Error(t, err)
	q.Start = "2026-02-31"
	_, err = svc.CampaignLedger(ctx, u.ID, q)
	require.Error(t, err)
	_, err = svc.CampaignLedger(ctx, 0, q)
	require.ErrorIs(t, err, service.ErrUserNotFound)
	for _, invalid := range []service.CampaignLedgerFilter{
		{Page: 1, PageSize: 101}, {Page: 0, PageSize: 10}, {Page: 1, PageSize: 10, AsOf: "invalid"}, {Page: 1, PageSize: 10, Kind: "invalid"},
	} {
		_, err = svc.CampaignLedger(ctx, u.ID, invalid)
		require.Error(t, err)
	}
	require.NotNil(t, view().NextExpiry)
	require.Equal(t, 1880., view().Available)
	_, err = db.PaymentOrder.UpdateOneID(third.ID).SetStatus(service.OrderStatusRefunding).Save(ctx)
	require.NoError(t, err)
	frozen := req(g.ID)
	_, err = repo.Apply(ctx, frozen)
	require.NoError(t, err)
	_, err = db.PaymentOrder.UpdateOneID(third.ID).SetStatus(service.OrderStatusCompleted).Save(ctx)
	require.NoError(t, err)
	check(frozen, 0, 100, "frozen")
	micro := req(g.ID)
	micro.BalanceCost = 0.00000001
	_, err = repo.Apply(ctx, micro)
	require.NoError(t, err)
	check(micro, 0, 0.00000001, "precision")
	require.NoError(t, refund(first))
	require.Equal(t, 880., view().Available)
	require.ErrorContains(t, refund(third), "人工审核")
	current, err := db.PaymentOrder.Get(ctx, third.ID)
	require.NoError(t, err)
	require.Equal(t, service.OrderStatusCompleted, current.Status)
	_, err = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_orders SET expires_at=now() WHERE user_id=$1`, u.ID)
	require.NoError(t, err)
	expired := req(g.ID)
	r, err = repo.Apply(ctx, expired)
	require.NoError(t, err)
	require.Equal(t, 100., r.BalanceCharged)
	require.Zero(t, view().Available)
	require.Equal(t, 880., view().Expired)
	_, err = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_orders SET expires_at=now()+interval '1 day' WHERE user_id=$1`, u.ID)
	require.NoError(t, err)
	check(expired, 0, 100, "expired")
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
	post := req(g.ID)
	r, err = repo.Apply(ctx, post)
	require.NoError(t, err)
	require.Equal(t, 100., r.BalanceCharged)
	check(post, 0, 100, "exhausted")
	check(cmd, 30, 70, "")
	check(blocked, 0, 100, "group")
	// Existing settlements without a decision must not inherit today's wallet state.
	_, err = integrationDB.ExecContext(ctx, `UPDATE usage_balance_settlements SET campaign_order_id=NULL,campaign_reason=NULL WHERE user_id=$1 AND api_key_id=$2 AND request_id=$3`, u.ID, key.ID, blocked.RequestID)
	require.NoError(t, err)
	legacy, err := usage.CampaignCharges(ctx, []service.UsageLog{{UserID: u.ID, APIKeyID: key.ID, RequestID: blocked.RequestID}})
	require.NoError(t, err)
	require.Empty(t, legacy)

	// One batch: percentage cap, partial last credit, wallet only, wallet floor.
	var requests []*service.UsageBillingCommand
	var logs []service.UsageLog
	for _, cost := range []float64{50, 50, 3, 30} {
		c := req(g.ID)
		c.UserID, c.APIKeyID, c.BalanceCost = sample.ID, sampleKey.ID, cost
		requests = append(requests, c)
		logs = append(logs, service.UsageLog{UserID: sample.ID, APIKeyID: sampleKey.ID, RequestID: c.RequestID})
	}
	_, err = repo.ApplyBatch(ctx, requests)
	require.NoError(t, err)
	duplicate, err := repo.Apply(ctx, requests[1])
	require.NoError(t, err)
	require.False(t, duplicate.Applied)
	shots, err := usage.CampaignCharges(ctx, logs)
	require.NoError(t, err)
	for i, want := range []service.CampaignCharge{
		{Campaign: saved.Campaign, Name: c.Name, Gift: 15, Balance: 35},
		{Campaign: saved.Campaign, Name: c.Name, Gift: 10, Balance: 40},
		{Campaign: saved.Campaign, Name: c.Name, Balance: 3, Reason: "exhausted"},
		{Campaign: saved.Campaign, Name: c.Name, Balance: 25, Absorbed: 5, Reason: "exhausted"},
	} {
		require.Equal(t, &want, shots[i])
	}
	wallet, err := svc.UserCampaign(ctx, sample.ID, false)
	require.NoError(t, err)
	require.Zero(t, wallet.Available)
	require.Equal(t, 25., wallet.Used)
	require.EqualValues(t, 2, ledger(sample.ID, service.CampaignLedgerFilter{Kind: "spend", Page: 1, PageSize: 10}).Total)
	account, err := users.GetByID(ctx, sample.ID)
	require.NoError(t, err)
	require.Zero(t, account.Balance)

	t.Run("one request across two lots and insufficient ordinary funds", func(t *testing.T) {
		apply := func(apiKey int64, request string, cost float64) service.UsageLog {
			t.Helper()
			cmd := req(g.ID)
			cmd.UserID, cmd.APIKeyID, cmd.RequestID, cmd.BalanceCost = multi.ID, apiKey, request, cost
			result, e := repo.Apply(ctx, cmd)
			require.NoError(t, e)
			require.True(t, result.Applied)
			return service.UsageLog{UserID: multi.ID, APIKeyID: apiKey, RequestID: request}
		}
		request := uuid.NewString()
		first := apply(multiKey.ID, request, 100)
		filter := service.CampaignLedgerFilter{Kind: "spend", Page: 1, PageSize: 1}
		page1, e := svc.CampaignLedger(ctx, multi.ID, filter)
		require.NoError(t, e)
		require.EqualValues(t, 2, page1.Total)
		require.NotZero(t, page1.AsOf)
		// Continued use with the same request ID on another key must not shift page 2.
		extraKey := mustCreateApiKey(t, db, &service.APIKey{UserID: multi.ID, GroupID: &g.ID})
		second := apply(extraKey.ID, request, 50)
		short := apply(multiKey.ID, uuid.NewString(), 205)
		filter.Page, filter.AsOf = 2, page1.AsOf.Format(time.RFC3339Nano)
		page2, e := svc.CampaignLedger(ctx, multi.ID, filter)
		require.NoError(t, e)
		require.EqualValues(t, 2, page2.Total)
		require.NotEqual(t, page1.Items[0].OrderID, page2.Items[0].OrderID)
		require.Equal(t, 30., page1.Items[0].Amount+page2.Items[0].Amount)
		filter.Page, filter.AsOf = 1, ""
		fresh, e := svc.CampaignLedger(ctx, multi.ID, filter)
		require.NoError(t, e)
		require.EqualValues(t, 3, fresh.Total)
		require.Equal(t, extraKey.ID, fresh.Items[0].APIKeyID)
		require.Equal(t, multiKey.ID, page1.Items[0].APIKeyID)
		require.Equal(t, request, fresh.Items[0].RequestID)
		charges, e := usage.CampaignCharges(ctx, []service.UsageLog{first, second, short})
		require.NoError(t, e)
		require.Equal(t, &service.CampaignCharge{Campaign: saved.Campaign, Name: c.Name, Gift: 30, Balance: 70}, charges[0])
		require.Equal(t, &service.CampaignCharge{Campaign: saved.Campaign, Name: c.Name, Gift: 15, Balance: 35}, charges[1])
		require.Equal(t, &service.CampaignCharge{Campaign: saved.Campaign, Name: c.Name, Reason: "balance", Balance: 204, Absorbed: 1}, charges[2])
		summary, e := svc.UserCampaign(ctx, multi.ID, false)
		require.NoError(t, e)
		require.Equal(t, 45., summary.Available)
	})
	t.Run("reuse published template without carrying progress or budget", func(t *testing.T) {
		oldWallet, e := svc.UserCampaign(ctx, multi.ID, false)
		require.NoError(t, e)
		require.Positive(t, oldWallet.Available)
		candidate := saved
		candidate.Start = saved.End
		candidate.End = saved.End.Add(time.Hour)
		_, e = svc.SaveRechargeCampaign(ctx, candidate)
		require.Error(t, e, "pausing must not unlock an unfinished campaign")

		// Simulate the deadline in the isolated fixture, without waiting or modifying grant snapshots.
		_, e = integrationDB.ExecContext(ctx, `UPDATE recharge_campaign_versions
 SET config=jsonb_set(config,'{end}',to_jsonb(now()-interval '1 minute')) WHERE revision=$1`, saved.Revision)
		require.NoError(t, e)
		ended := view()
		require.Equal(t, "ended", ended.State)
		require.Nil(t, ended.Config)
		require.NotEmpty(t, ended.Orders)
		admin, e := svc.AdminCampaign(ctx)
		require.NoError(t, e)
		require.Len(t, admin.Templates, 1)
		require.Equal(t, saved.Revision, admin.Templates[0].Revision)
		candidate.Locked = false
		candidate.Name = "春节充值礼"
		candidate.Preheat = false
		candidate.Budget, candidate.Groups = 0, []int64{}
		next, e := svc.SaveRechargeCampaign(ctx, candidate)
		require.NoError(t, e)
		require.Equal(t, saved.Campaign+1, next.Campaign)
		t.Cleanup(func() { cleanupCampaign(next.Campaign) })
		require.False(t, next.Locked)
		require.False(t, next.Enabled)
		_, e = svc.SaveRechargeCampaign(ctx, candidate)
		require.Error(t, e, "stale template cannot overwrite the new revision")
		next.Enabled, next.Budget, next.Groups = true, saved.Budget, saved.Groups
		next, e = svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		before, e := svc.UserCampaign(ctx, multi.ID, true)
		require.NoError(t, e)
		require.Equal(t, "before", before.State)
		require.NotNil(t, before.NextTransition)
		require.True(t, before.NextTransition.Equal(next.Start))
		require.Nil(t, before.Config)
		require.Empty(t, before.Templates)
		require.Zero(t, before.Principal)
		require.Zero(t, before.Granted)
		require.Equal(t, oldWallet.Available, before.Available)
		next.Start = next.Start.Add(5 * time.Minute)
		next.Percent, next.Days = 35, 45
		next.HideKeys, next.HideRedeem = true, true
		next.Preheat = true
		next, e = svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		preheat := view()
		require.Equal(t, next.Name, preheat.Config.Name)
		require.Equal(t, 35, preheat.Config.Percent)
		require.True(t, preheat.Config.HideKeys && preheat.Config.HideRedeem)
		require.True(t, preheat.Config.Start.Equal(next.Start))
		require.Zero(t, preheat.Config.Budget)
		require.Empty(t, preheat.Templates)
		require.Empty(t, preheat.Unfunded)
		admin, e = svc.AdminCampaign(ctx)
		require.NoError(t, e)
		require.Len(t, admin.Templates, 2)
		require.Equal(t, saved.Name, admin.Templates[1].Name)
		require.Equal(t, next.Name, admin.Templates[0].Name)

		next.Start = time.Now().Add(-time.Second)
		next, e = svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		pay(multi, 12000, 618)
		active, e := svc.UserCampaign(ctx, multi.ID, false)
		require.NoError(t, e)
		require.Equal(t, "active", active.State)
		require.EqualValues(t, 12000, active.Principal)
		require.Equal(t, 165., active.Granted)
		require.Equal(t, oldWallet.Available+165, active.Available)
		cross := req(g.ID)
		cross.UserID, cross.APIKeyID, cross.BalanceCost = multi.ID, multiKey.ID, 400
		settled, e := repo.Apply(ctx, cross)
		require.NoError(t, e)
		require.Equal(t, 280., settled.BalanceCharged)
		charges, e := usage.CampaignCharges(ctx, []service.UsageLog{{UserID: multi.ID, APIKeyID: multiKey.ID, RequestID: cross.RequestID}})
		require.NoError(t, e)
		require.Equal(t, next.Campaign, charges[0].Campaign)
		require.Contains(t, charges[0].Name, saved.Name)
		require.Contains(t, charges[0].Name, next.Name)
		require.Equal(t, 120., charges[0].Gift)
		require.Equal(t, 280., charges[0].Balance)

		buyer := mustCreateUser(t, db, &service.User{})
		checkGrant := func(want float64) {
			v, e := svc.UserCampaign(ctx, buyer.ID, true)
			require.NoError(t, e)
			require.Equal(t, want, v.Granted)
			require.Equal(t, want, v.Available)
		}
		low := pay(buyer, 2000, 103)
		checkGrant(25)
		next.Tiers[0].Gift = 10
		next.End = next.End.Add(time.Hour)
		next, e = svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		checkGrant(25)
		high := pay(buyer, 2000, 103)
		checkGrant(50)
		next.Tiers[0].Gift = 3
		next, e = svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		last := pay(buyer, 100, 5)
		checkGrant(50)
		require.NoError(t, refund(last))
		checkGrant(50)
		require.NoError(t, refund(low))
		checkGrant(50)
		require.NoError(t, refund(high))
		checkGrant(0)

		// Delayed fulfillment retains the verified tier but cannot exceed the revised budget.
		lateBuyer := mustCreateUser(t, db, &service.User{})
		late := pending(lateBuyer, 100000, 5400)
		_, e = integrationDB.ExecContext(ctx, `UPDATE payment_orders SET status=$1,paid_at=clock_timestamp() WHERE id=$2`, service.OrderStatusPaid, late.ID)
		require.NoError(t, e)
		next.Budget = 1940
		next.Tiers[len(next.Tiers)-1].Gift = 300
		next, e = svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		require.NoError(t, svc.ExecuteBalanceFulfillment(ctx, late.ID))
		lateView, e := svc.UserCampaign(ctx, lateBuyer.ID, true)
		require.NoError(t, e)
		require.Equal(t, 1940., lateView.Withheld)
		require.Zero(t, lateView.Granted)

		next.Enabled, next.EndedEarly = false, true
		next.Name = "ignore unsaved edits"
		next, e = svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		require.Equal(t, "春节充值礼", next.Name)
		require.Equal(t, "ended", view().State)
		next.Enabled, next.EndedEarly = true, false
		_, e = svc.SaveRechargeCampaign(ctx, next)
		require.Error(t, e)
		pay(buyer, 2000, 103)
		checkGrant(0)
		next.Enabled, next.Locked = false, false
		_, e = svc.SaveRechargeCampaign(ctx, next)
		require.Error(t, e, "cannot backdate a new campaign into the previous period")
		next.Start = time.Now().Add(time.Minute)
		fresh, e := svc.SaveRechargeCampaign(ctx, next)
		require.NoError(t, e)
		t.Cleanup(func() { cleanupCampaign(fresh.Campaign) })
		require.Equal(t, next.Campaign+1, fresh.Campaign)
	})
}
