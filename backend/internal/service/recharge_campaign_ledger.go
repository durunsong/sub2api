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
	// A lower schedule must never turn a later recharge into a debit.
	gift := decimal.Max(decimal.Zero, decimal.New(c.Entitlement(previous+principal), -2).Sub(issued))
	withheld := decimal.Zero
	if gift.IsPositive() {
		var funded bool
		err = campaignRow(ctx, db, `UPDATE recharge_campaign_budgets SET issued=issued+$2
 WHERE campaign=$1 AND issued+$2 <= LEAST($3::numeric, (SELECT (config->>'budget')::numeric
 FROM recharge_campaign_versions WHERE campaign=$1 ORDER BY revision DESC LIMIT 1)) RETURNING true`, []any{c.Campaign, gift, c.Budget}, &funded)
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
	var campaign, principal, refunded int64
	err := campaignRow(ctx, db, `SELECT campaign,principal,refunded FROM recharge_campaign_orders WHERE order_id=$1 AND user_id=$2`, []any{p.OrderID, uid}, &campaign, &principal, &refunded)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if refunded > 0 {
		return nil
	}
	if p.Order.PayAmount <= 0 || p.GatewayAmount <= 0 {
		return campaignInvalid("无法核对活动订单退款本金，请人工审核")
	}
	fen := min(principal, decimal.NewFromInt(principal).Mul(decimal.NewFromFloat(p.GatewayAmount)).DivRound(decimal.NewFromFloat(p.Order.PayAmount), 0).IntPart())
	// Replay net contributions in grant order. A refund on an old revision must
	// neither reprice newer payments nor erase rights earned before a rate cut.
	rows, err := db.QueryContext(ctx, `SELECT o.order_id,o.principal-o.refunded,o.granted-o.revoked,o.used,
 o.withheld>0,p.status IN ('REFUNDING','REFUND_PENDING'),v.config->'tiers',v.config->>'multiplier'
 FROM recharge_campaign_orders o JOIN payment_orders p ON p.id=o.order_id
 JOIN recharge_campaign_versions v ON v.revision=o.revision WHERE o.user_id=$1 AND o.campaign=$2
 ORDER BY o.created_at,o.order_id`, uid, campaign)
	if err != nil {
		return err
	}
	defer rows.Close()
	var net, peak int64
	var issued, spent decimal.Decimal
	for rows.Next() {
		var id, contribution int64
		var granted, used decimal.Decimal
		var withheld, pending bool
		var tiers []byte
		var rule RechargeCampaign
		if err = rows.Scan(&id, &contribution, &granted, &used, &withheld, &pending, &tiers, &rule.Multiplier); err != nil {
			return err
		}
		if id == p.OrderID {
			contribution -= fen
		} else if pending {
			return campaignInvalid("该用户有活动充值退款正在处理，请稍后重试")
		}
		issued, spent = issued.Add(granted), spent.Add(used)
		net += contribution
		if contribution > 0 && !withheld {
			if err = json.Unmarshal(tiers, &rule.Tiers); err != nil {
				return err
			}
			if earned := rule.Entitlement(net); earned > peak {
				peak = earned
			}
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if err = rows.Close(); err != nil {
		return err
	}
	target := decimal.New(peak, -2)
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
 UPDATE recharge_campaign_orders o SET revoked=o.revoked+LEAST(available,$3::numeric-prior) FROM lots WHERE o.order_id=lots.order_id AND prior<$3`, uid, campaign, issued.Sub(target))
	return err
}
