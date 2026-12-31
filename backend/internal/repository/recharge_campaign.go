package repository

import (
	"context"
	"database/sql"
	"errors"
	"slices"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
	"github.com/shopspring/decimal"
)

type campaignLot struct {
	id        int64
	remaining decimal.Decimal
	percent   int64
	groups    pq.Int64Array
}

// The caller has already claimed unique requests. Acquire the same user lock
// as fulfillment/refund before reading lots; use a fresh statement snapshot
// after waiting. All writes roll back with the original wallet settlement.
func applyCampaignCredits(ctx context.Context, tx *sql.Tx, cmds []*service.UsageBillingCommand, costs []string) error {
	var groups []int64
	for _, c := range cmds {
		if c.CampaignGroupID > 0 && c.SubscriptionID == nil && c.BillingType == service.BillingTypeBalance && c.ImageCount == 0 && c.MediaType == "" {
			groups = append(groups, c.CampaignGroupID)
		} else {
			groups = append(groups, 0)
		}
	}
	if slices.Max(groups) == 0 {
		return nil
	}
	uid := cmds[0].UserID
	var balance decimal.Decimal
	err := tx.QueryRowContext(ctx, `SELECT balance FROM users WHERE id=$1 AND deleted_at IS NULL AND EXISTS(
 SELECT 1 FROM recharge_campaign_orders WHERE user_id=$1 AND expires_at>now() AND granted>used+revoked) FOR UPDATE`, uid).Scan(&balance)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	rows, err := tx.QueryContext(ctx, `SELECT o.order_id,o.granted-o.used-o.revoked,(v.config->>'percent')::int,
 ARRAY(SELECT g.id FROM groups g JOIN users u ON u.id=o.user_id
 WHERE g.id=ANY($2::bigint[]) AND g.deleted_at IS NULL AND g.status='active' AND g.subscription_type='standard'
 AND NOT COALESCE((g.token_quota->>'enabled')::boolean,false) AND (v.config->'groups') @> to_jsonb(g.id)
 AND ((NOT g.is_exclusive AND NOT u.restrict_public_groups) OR EXISTS (SELECT 1 FROM user_allowed_groups a WHERE a.user_id=u.id AND a.group_id=g.id)))
 FROM recharge_campaign_orders o JOIN recharge_campaign_versions v USING(revision)
 WHERE o.user_id=$1 AND o.expires_at>statement_timestamp() AND o.granted>o.used+o.revoked
 AND NOT EXISTS (SELECT 1 FROM recharge_campaign_orders hold JOIN payment_orders p ON p.id=hold.order_id WHERE hold.user_id=o.user_id AND hold.campaign=o.campaign AND p.status IN ('REFUNDING','REFUND_PENDING'))
 ORDER BY o.expires_at,o.order_id FOR UPDATE OF o`, uid, pq.Array(groups))
	if err != nil {
		return err
	}
	defer rows.Close()
	var lots []campaignLot
	for rows.Next() {
		var l campaignLot
		if err = rows.Scan(&l.id, &l.remaining, &l.percent, &l.groups); err != nil {
			return err
		}
		lots = append(lots, l)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for i, cmd := range cmds {
		cost := usageBillingAmount(cmd.BalanceCost)
		taken := decimal.Zero
		if groups[i] != 0 && balance.GreaterThanOrEqual(cost) {
			// An older campaign cannot be stacked with a later, higher cap.
			var firstPercent int64
			for k := range lots {
				l := &lots[k]
				if !l.remaining.IsPositive() || !slices.Contains(l.groups, groups[i]) {
					continue
				}
				if firstPercent == 0 {
					firstPercent = l.percent
				}
				cap := cost.Mul(decimal.New(min(firstPercent, l.percent), -2)).Truncate(service.UsageBillingMonetaryScale)
				amount := decimal.Min(cap.Sub(taken), l.remaining)
				if !amount.IsPositive() {
					continue
				}
				_, err = tx.ExecContext(ctx, `WITH charged AS (UPDATE recharge_campaign_orders SET used=used+$1 WHERE order_id=$2 RETURNING order_id)
 INSERT INTO recharge_campaign_spends(order_id,api_key_id,request_id,group_id,amount,user_id) SELECT order_id,$3,$4,$5,$1,$6 FROM charged`, amount, l.id, cmd.APIKeyID, cmd.RequestID, groups[i], uid)
				if err != nil {
					return err
				}
				taken = taken.Add(amount)
				l.remaining = l.remaining.Sub(amount)
			}
		}
		net := cost.Sub(taken)
		costs[i] = net.String()
		balance = balance.Sub(net)
	}
	return nil
}
