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
	id                       int64
	remaining                decimal.Decimal
	percent                  int64
	groups                   pq.Int64Array
	expired, frozen, revoked bool
}

// Parallel arrays match the wallet settlement's request ordinality. Empty
// arrays are padded with NULL by unnest for users with no gift history.
type campaignSkips struct {
	orders  []int64
	reasons []string
}

func (s *campaignSkips) record(i, n int, id int64, reason string) {
	if s.orders == nil {
		s.orders = make([]int64, n)
		s.reasons = make([]string, n)
	}
	s.orders[i], s.reasons[i] = id, reason
}

func isCampaignUsage(c *service.UsageBillingCommand) bool {
	return c.SubscriptionID == nil && c.BillingType == service.BillingTypeBalance &&
		(c.Model != "" || c.ImageCount > 0 || c.MediaType != "" || c.CampaignGroupID > 0)
}

// The caller has already claimed unique requests. Acquire the same user lock
// as fulfillment/refund before reading lots; use a fresh statement snapshot
// after waiting. All writes roll back with the original wallet settlement.
func applyCampaignCredits(ctx context.Context, tx *sql.Tx, cmds []*service.UsageBillingCommand, costs []string, skipped *campaignSkips) error {
	var groups []int64
	var billableUsage bool
	for _, c := range cmds {
		billableUsage = billableUsage || isCampaignUsage(c)
		if c.CampaignGroupID > 0 && isCampaignUsage(c) && c.ImageCount == 0 && c.MediaType == "" {
			groups = append(groups, c.CampaignGroupID)
		} else {
			groups = append(groups, 0)
		}
	}
	if !billableUsage {
		return nil
	}
	uid := cmds[0].UserID
	var balance decimal.Decimal
	err := tx.QueryRowContext(ctx, `SELECT balance FROM users WHERE id=$1 AND deleted_at IS NULL AND EXISTS(
 SELECT 1 FROM recharge_campaign_orders WHERE user_id=$1 AND granted>0) FOR UPDATE`, uid).Scan(&balance)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	rows, err := tx.QueryContext(ctx, `SELECT o.order_id,o.granted-o.used-o.revoked,(v.config->>'percent')::int,
 o.expires_at<=statement_timestamp(),o.revoked=o.granted,
 EXISTS (SELECT 1 FROM recharge_campaign_orders hold JOIN payment_orders p ON p.id=hold.order_id WHERE hold.user_id=o.user_id AND hold.campaign=o.campaign AND p.status IN ('REFUNDING','REFUND_PENDING')),
 ARRAY(SELECT g.id FROM groups g JOIN users u ON u.id=o.user_id
 WHERE g.id=ANY($2::bigint[]) AND g.deleted_at IS NULL AND g.status='active' AND g.subscription_type='standard'
 AND NOT COALESCE((g.token_quota->>'enabled')::boolean,false) AND (v.config->'groups') @> to_jsonb(g.id)
 AND ((NOT g.is_exclusive AND NOT u.restrict_public_groups) OR EXISTS (SELECT 1 FROM user_allowed_groups a WHERE a.user_id=u.id AND a.group_id=g.id)))
 FROM recharge_campaign_orders o JOIN recharge_campaign_versions v USING(revision)
 WHERE o.user_id=$1 AND o.granted>0 AND (
   (o.expires_at>statement_timestamp() AND o.granted>o.used+o.revoked)
   OR o.order_id=(SELECT order_id FROM recharge_campaign_orders WHERE user_id=$1 AND granted>0 ORDER BY (granted>revoked) DESC,expires_at DESC,order_id DESC LIMIT 1))
 ORDER BY o.expires_at,o.order_id FOR UPDATE OF o`, uid, pq.Array(groups))
	if err != nil {
		return err
	}
	defer rows.Close()
	var lots []campaignLot
	for rows.Next() {
		var l campaignLot
		if err = rows.Scan(&l.id, &l.remaining, &l.percent, &l.expired, &l.revoked, &l.frozen, &l.groups); err != nil {
			return err
		}
		lots = append(lots, l)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if len(lots) == 0 {
		return nil
	}
	for i, cmd := range cmds {
		cost := usageBillingAmount(cmd.BalanceCost)
		taken := decimal.Zero
		if groups[i] != 0 && balance.GreaterThanOrEqual(cost) {
			// An older campaign cannot be stacked with a later, higher cap.
			var firstPercent int64
			for k := range lots {
				l := &lots[k]
				if l.expired || l.frozen || !l.remaining.IsPositive() || !slices.Contains(l.groups, groups[i]) {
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
		if taken.IsZero() && isCampaignUsage(cmd) {
			order, reason := campaignSkipReason(lots, groups[i], balance.LessThan(cost))
			skipped.record(i, len(cmds), order, reason)
		}
		net := cost.Sub(taken)
		costs[i] = net.String()
		balance = balance.Sub(net)
	}
	return nil
}

// Use the same locked lots as allocation, including debits earlier in this
// batch. The last granted lot explains requests after the wallet runs out.
func campaignSkipReason(lots []campaignLot, group int64, short bool) (int64, string) {
	fallback := lots[len(lots)-1]
	var frozen int64
	for _, l := range lots {
		if l.expired || !l.remaining.IsPositive() {
			continue
		}
		fallback = l
		if group == 0 {
			return l.id, "unsupported"
		}
		if !slices.Contains(l.groups, group) {
			continue
		}
		if l.frozen {
			frozen = l.id
			continue
		}
		if short {
			return l.id, "balance"
		}
		return l.id, "precision"
	}
	switch {
	case frozen != 0:
		return frozen, "frozen"
	case !fallback.remaining.IsPositive() && fallback.revoked:
		return fallback.id, "revoked"
	case !fallback.remaining.IsPositive():
		return fallback.id, "exhausted"
	case fallback.expired:
		return fallback.id, "expired"
	default:
		return fallback.id, "group"
	}
}
