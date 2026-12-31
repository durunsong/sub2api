package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"

	"entgo.io/ent/dialect"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/shopspring/decimal"
)

// Called only inside the lease-guarded transition to COMPLETED. Older orders
// without a validated pre-fee snapshot are deliberately not reconstructed.
func grantCampaign(ctx context.Context, db *dbent.Client, o *dbent.PaymentOrder) error {
	if o.OrderType != payment.OrderTypeBalance || o.PaidAt == nil || PaymentOrderCurrency(o) != "CNY" {
		return nil
	}
	principal, err := strconv.ParseInt(psSnapshotStringValue(o.ProviderSnapshot["campaign_principal_fen"]), 10, 64)
	if err != nil || principal <= 0 {
		return nil
	}
	if _, err = db.ExecContext(ctx, `SELECT pg_advisory_xact_lock_shared(2101268)`); err != nil {
		return err
	}
	c, err := campaignAt(ctx, db, *o.PaidAt)
	if err != nil {
		return err
	}
	if !c.Enabled || !c.InWindow(*o.PaidAt) || decimal.NewFromFloat(c.Multiplier).String() != psSnapshotStringValue(o.ProviderSnapshot["campaign_multiplier"]) {
		return nil
	}
	if err = lockCampaignUser(ctx, db, o.UserID); err != nil {
		return err
	}
	var previous int64
	var issued decimal.Decimal
	err = campaignRow(ctx, db, `SELECT COALESCE(SUM(principal-refunded),0), COALESCE(SUM(granted-revoked),0) FROM recharge_campaign_orders WHERE campaign=$1 AND user_id=$2`, []any{c.Campaign, o.UserID}, &previous, &issued)
	if err != nil {
		return err
	}
	gift := decimal.New(c.Entitlement(previous+principal), -2).Sub(issued)
	withheld := decimal.Zero
	if gift.IsPositive() {
		var funded bool
		err = campaignRow(ctx, db, `UPDATE recharge_campaign_budgets SET issued=issued+$2 WHERE campaign=$1 AND issued+$2 <= $3 RETURNING true`, []any{c.Campaign, gift, c.Budget}, &funded)
		if errors.Is(err, sql.ErrNoRows) {
			withheld, gift = gift, decimal.Zero
		} else if err != nil {
			return err
		}
	}
	_, err = db.ExecContext(ctx, `INSERT INTO recharge_campaign_orders(order_id,user_id,campaign,revision,principal,granted,withheld,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+$8::integer*interval '24 hours')`, o.ID, o.UserID, c.Campaign, c.Revision, principal, gift, withheld, c.Days)
	return err
}

func lockCampaignUser(ctx context.Context, db *dbent.Client, uid int64) error {
	var id int64
	return campaignRow(ctx, db, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, []any{uid}, &id)
}

// Lock the wallet in the same transaction that claims REFUNDING. Settlement
// checks pending orders after taking this same lock. A gateway failure thereby
// releases the hold via the existing order state machine, including retries.
func campaignRefund(ctx context.Context, db *dbent.Client, p *RefundPlan, final bool) error {
	if p.Order == nil || p.Order.OrderType != payment.OrderTypeBalance || paymentAuditDialect(db) != dialect.Postgres || p.Order.ProviderSnapshot["campaign_principal_fen"] == nil {
		return nil
	}
	uid := p.Order.UserID
	if err := lockCampaignUser(ctx, db, uid); err != nil {
		return err
	}
	var raw []byte
	var principal, refunded int64
	err := campaignRow(ctx, db, `SELECT v.config,o.principal,o.refunded FROM recharge_campaign_orders o JOIN recharge_campaign_versions v USING(revision) WHERE o.order_id=$1 AND o.user_id=$2`, []any{p.OrderID, uid}, &raw, &principal, &refunded)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if refunded > 0 {
		return nil
	}
	var c RechargeCampaign
	if err = json.Unmarshal(raw, &c); err != nil {
		return err
	}
	var net int64
	var issued, spent decimal.Decimal
	var busy bool
	err = campaignRow(ctx, db, `SELECT SUM(o.principal-o.refunded),SUM(o.granted-o.revoked),SUM(o.used),bool_or(o.order_id<>$3 AND p.status IN ('REFUNDING','REFUND_PENDING')) FROM recharge_campaign_orders o JOIN payment_orders p ON p.id=o.order_id WHERE o.user_id=$1 AND o.campaign=$2`, []any{uid, c.Campaign, p.OrderID}, &net, &issued, &spent, &busy)
	if err != nil {
		return err
	}
	if busy {
		return campaignInvalid("该用户有活动充值退款正在处理，请稍后重试")
	}
	if p.Order.PayAmount <= 0 || p.GatewayAmount <= 0 {
		return campaignInvalid("无法核对活动订单退款本金，请人工审核")
	}
	fen := min(principal, decimal.NewFromInt(principal).Mul(decimal.NewFromFloat(p.GatewayAmount)).DivRound(decimal.NewFromFloat(p.Order.PayAmount), 0).IntPart())
	target := decimal.New(c.Entitlement(net-fen), -2)
	if spent.GreaterThan(target) {
		return campaignInvalid("需追回的活动赠金已使用，请人工审核，未自动扣款")
	}
	if !final {
		return nil
	}
	if _, err = db.ExecContext(ctx, `UPDATE recharge_campaign_orders SET refunded=$1 WHERE order_id=$2`, fen, p.OrderID); err != nil {
		return err
	}
	if !issued.GreaterThan(target) {
		return nil
	}
	// Count unused expired lots first, so expiry never costs the user twice.
	_, err = db.ExecContext(ctx, `WITH lots AS (
 SELECT order_id,granted-used-revoked AS available,
 COALESCE(SUM(granted-used-revoked) OVER(ORDER BY (expires_at<=now()) DESC,expires_at DESC,order_id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS prior
 FROM recharge_campaign_orders WHERE user_id=$1 AND campaign=$2)
 UPDATE recharge_campaign_orders o SET revoked=o.revoked+LEAST(available,$3::numeric-prior) FROM lots WHERE o.order_id=lots.order_id AND prior<$3`, uid, c.Campaign, issued.Sub(target))
	return err
}
