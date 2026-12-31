package service

import (
	"context"
	"encoding/json"
	"slices"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/lib/pq"
	"github.com/shopspring/decimal"
)

type CampaignView struct {
	Templates      []RechargeCampaign `json:"templates,omitempty"`
	NextTransition *time.Time         `json:"next_transition,omitempty"`
	TodayUsed      float64            `json:"today_used"`
	ServerNow      time.Time          `json:"server_now"`
	NextExpiry     *time.Time         `json:"next_expiry,omitempty"`
	HasHistory     bool               `json:"has_history"`
	Credits        map[int64]int64    `json:"credit_cents,omitempty"`
	Unfunded       []int64            `json:"unfunded,omitempty"`
	Config         *RechargeCampaign  `json:"config,omitempty"`
	State          string             `json:"state"`
	GroupNames     map[int64]string   `json:"group_names,omitempty"`
	Principal      int64              `json:"principal_fen"`
	Granted        float64            `json:"granted"`
	Available      float64            `json:"available"`
	Used           float64            `json:"used"`
	Revoked        float64            `json:"revoked"`
	Expired        float64            `json:"expired"`
	Withheld       float64            `json:"withheld"`
	Orders         json.RawMessage    `json:"orders,omitempty"`
	Spends         json.RawMessage    `json:"spends,omitempty"`
}

func (s *PaymentService) AdminCampaign(ctx context.Context) (CampaignView, error) {
	return s.campaignView(ctx, 0, false)
}

func (s *PaymentService) UserCampaign(ctx context.Context, uid int64, history bool) (CampaignView, error) {
	if uid <= 0 {
		return CampaignView{}, ErrUserNotFound
	}
	return s.campaignView(ctx, uid, history)
}

func (s *PaymentService) campaignView(ctx context.Context, uid int64, history bool) (CampaignView, error) {
	out := CampaignView{ServerNow: time.Now()}
	db := s.entClient
	c, err := campaignAt(ctx, db, time.Time{})
	if err != nil {
		return out, err
	}
	if c.Revision == 0 && uid != 0 {
		return out, nil
	}
	cfg, err := s.campaignSettings(ctx)
	if err != nil {
		return out, err
	}
	if c.Revision == 0 {
		c = NewRechargeCampaign()
		c.Multiplier = cfg.BalanceRechargeMultiplier
	}
	groups, err := campaignGroups(ctx, db, uid)
	if err != nil {
		return out, err
	}
	groupIDs := make([]int64, 0, len(groups))
	for id := range groups {
		groupIDs = append(groupIDs, id)
	}
	var total decimal.Decimal
	err = campaignRow(ctx, db, `SELECT COALESCE((SELECT issued FROM recharge_campaign_budgets WHERE campaign=$1),0)`, []any{c.Campaign}, &total)
	if err != nil {
		return out, err
	}
	now := time.Now()
	out.ServerNow = now
	switch {
	case !c.Locked:
		out.State = "draft"
	case c.EndedEarly || !now.Before(c.End):
		out.State = "ended"
	case !c.Enabled:
		out.State = "paused"
	case !cfg.Enabled || cfg.BalanceDisabled || cfg.RechargeBonusMode == RechargeBonusModeDiscount || cfg.BalanceRechargeMultiplier != c.Multiplier:
		out.State = "incompatible"
	case now.Before(c.Start):
		out.State = "before"
	case total.GreaterThanOrEqual(decimal.NewFromInt(c.Budget)):
		out.State = "exhausted"
	default:
		out.State = "active"
	}
	// Progress is scoped to this campaign; the wallet survives campaign changes.
	err = campaignRow(ctx, db, `WITH wallet AS (
 SELECT o.*,o.granted-o.used-o.revoked AS remaining,
   o.expires_at>now() AND o.granted>o.used+o.revoked
   AND ($2::bigint=0 OR ARRAY(SELECT jsonb_array_elements_text(v.config->'groups')::bigint) && $3::bigint[])
   AND NOT EXISTS (
    SELECT 1 FROM recharge_campaign_orders h JOIN payment_orders p ON p.id=h.order_id
    WHERE h.campaign=o.campaign AND h.user_id=o.user_id AND p.status IN ('REFUNDING','REFUND_PENDING')) AS usable
 FROM recharge_campaign_orders o JOIN recharge_campaign_versions v USING(revision)
 WHERE CASE WHEN $2::bigint=0 THEN o.campaign=$1 ELSE o.user_id=$2 END
 ) SELECT COUNT(*)>0,COALESCE(SUM(principal-refunded) FILTER(WHERE campaign=$1),0),
 COALESCE(SUM(granted-revoked) FILTER(WHERE campaign=$1),0),COALESCE(SUM(used),0),COALESCE(SUM(revoked),0),
 COALESCE(SUM(granted-used-revoked) FILTER(WHERE expires_at<=now()),0),COALESCE(SUM(withheld) FILTER(WHERE campaign=$1),0),
 COALESCE(SUM(remaining) FILTER(WHERE usable),0), MIN(expires_at) FILTER(WHERE usable),
 COALESCE((SELECT SUM(amount) FROM recharge_campaign_spends WHERE $2>0 AND user_id=$2
 AND created_at>=date_trunc('day',now(),'Asia/Shanghai')),0)
 FROM wallet`, []any{c.Campaign, uid, pq.Array(groupIDs)}, &out.HasHistory, &out.Principal, &out.Granted, &out.Used, &out.Revoked, &out.Expired, &out.Withheld, &out.Available, &out.NextExpiry, &out.TodayUsed)
	if err != nil {
		return out, err
	}
	if uid == 0 {
		out.Config = &c
		out.GroupNames = groups
		// Only administrators can reuse published revisions, including their private rules.
		var raw []byte
		err = campaignRow(ctx, db, `SELECT COALESCE(json_agg(config ORDER BY campaign DESC),'[]') FROM (
 SELECT DISTINCT ON (campaign) campaign,config FROM recharge_campaign_versions
 WHERE config->>'locked'='true' ORDER BY campaign DESC,revision DESC LIMIT 30) t`, nil, &raw)
		if err != nil {
			return out, err
		}
		err = json.Unmarshal(raw, &out.Templates)
		return out, err
	}
	if out.State == "before" {
		out.NextTransition = &c.Start
	}
	if out.State == "active" || out.State == "before" && c.Preheat {
		out.Credits = make(map[int64]int64, len(c.Tiers))
		remaining := decimal.NewFromInt(c.Budget).Sub(total)
		for _, tier := range c.Tiers {
			cents := c.tierCents(tier)
			out.Credits[tier.Amount] = cents
			if decimal.New(cents, -2).Sub(decimal.NewFromFloat(out.Granted)).GreaterThan(remaining) {
				out.Unfunded = append(out.Unfunded, tier.Amount)
			}
		}
		if out.State == "active" {
			for _, tier := range c.Tiers {
				if tier.Amount*100 > out.Principal || slices.Contains(out.Unfunded, tier.Amount) {
					if slices.Contains(out.Unfunded, tier.Amount) {
						out.State = "exhausted"
					}
					break
				}
			}
		}
		if out.State == "exhausted" {
			out.Credits, out.Unfunded = nil, nil
		} else {
			c.Budget = 0
			c.Groups = slices.DeleteFunc(c.Groups, func(id int64) bool { _, ok := groups[id]; return !ok })
			out.Config = &c
			out.GroupNames = map[int64]string{}
			for _, id := range c.Groups {
				out.GroupNames[id] = groups[id]
			}
		}
	}
	if !history {
		return out, nil
	}
	if err = campaignRow(ctx, db, `SELECT COALESCE(json_agg(l),'[]') FROM (SELECT o.order_id,o.principal,o.refunded,o.granted,o.used,o.revoked,o.withheld,o.expires_at,o.created_at,v.config->>'name' AS name,(v.config->>'percent')::int AS percent,
 ARRAY(SELECT g.name FROM groups g WHERE g.id=ANY($2::bigint[]) AND (v.config->'groups') @> to_jsonb(g.id) ORDER BY g.id) AS groups,
 EXISTS(SELECT 1 FROM recharge_campaign_orders h JOIN payment_orders p ON p.id=h.order_id WHERE h.user_id=$1 AND h.campaign=o.campaign AND p.status IN ('REFUNDING','REFUND_PENDING')) AS frozen, o.expires_at<=now() AS expired
 FROM recharge_campaign_orders o JOIN recharge_campaign_versions v USING(revision) WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 100) l`, []any{uid, pq.Array(groupIDs)}, &out.Orders); err != nil {
		return out, err
	}
	err = campaignRow(ctx, db, `SELECT COALESCE(json_agg(s),'[]') FROM (SELECT d.order_id,d.amount,d.created_at,d.group_id FROM recharge_campaign_spends d WHERE d.user_id=$1 ORDER BY d.created_at DESC LIMIT 100) s`, []any{uid}, &out.Spends)
	return out, err
}

// CampaignReceipt is separate from the normal balance (including bonus_amount).
type CampaignReceipt struct {
	Name     string  `json:"name"`
	Granted  float64 `json:"granted"`
	Revoked  float64 `json:"revoked"`
	Withheld float64 `json:"withheld"`
}

// Only accept orders already authorized and loaded by the caller. Do not use
// this on anonymous order lookups or accept client-supplied order ID lists.
func (s *PaymentService) CampaignReceipts(ctx context.Context, orders []*dbent.PaymentOrder) (map[int64]*CampaignReceipt, error) {
	var ids []int64
	for _, o := range orders {
		if o != nil && o.ProviderSnapshot["campaign_principal_fen"] != nil {
			ids = append(ids, o.ID)
		}
	}
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := s.entClient.QueryContext(ctx, `SELECT o.order_id,v.config->>'name',o.granted,o.revoked,o.withheld
 FROM recharge_campaign_orders o JOIN recharge_campaign_versions v USING(revision)
 WHERE o.order_id=ANY($1::bigint[])`, pq.Array(ids))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[int64]*CampaignReceipt)
	for rows.Next() {
		var id int64
		var receipt CampaignReceipt
		if err = rows.Scan(&id, &receipt.Name, &receipt.Granted, &receipt.Revoked, &receipt.Withheld); err != nil {
			return nil, err
		}
		out[id] = &receipt
	}
	return out, rows.Err()
}

// CampaignCharge is read from committed ledgers, not inferred from usage prices.
type CampaignCharge struct {
	// Latest participating campaign; amounts always represent the full settlement.
	Campaign int64   `json:"campaign"`
	Name     string  `json:"name"`
	Reason   string  `json:"reason,omitempty"`
	Absorbed float64 `json:"absorbed,omitempty"`
	Gift     float64 `json:"gift"`
	Balance  float64 `json:"balance"`
}

// CampaignCharges joins one authorized page by the full owner/request key.
// Multi-lot deductions collapse to one result at the input row's position.
func (s *UsageService) CampaignCharges(ctx context.Context, logs []UsageLog) (map[int]*CampaignCharge, error) {
	if s == nil || s.entClient == nil || len(logs) == 0 {
		return nil, nil
	}
	users, keys, requests := make([]int64, len(logs)), make([]int64, len(logs)), make([]string, len(logs))
	for i, l := range logs {
		users[i], keys[i], requests[i] = l.UserID, l.APIKeyID, l.RequestID
	}
	rows, err := s.entClient.QueryContext(ctx, `SELECT r.ord-1, COALESCE(SUM(d.amount),0), w.charged_amount, w.absorbed_amount,
 string_agg(DISTINCT v.config->>'name','、' ORDER BY v.config->>'name'), COALESCE(w.campaign_reason,''), MAX(o.campaign)
 FROM unnest($1::bigint[], $2::bigint[], $3::text[]) WITH ORDINALITY AS r(user_id,api_key_id,request_id,ord)
 JOIN usage_balance_settlements w USING(user_id,api_key_id,request_id)
 LEFT JOIN recharge_campaign_spends d USING(user_id,api_key_id,request_id)
 JOIN recharge_campaign_orders o ON o.user_id=r.user_id AND o.order_id=COALESCE(d.order_id,w.campaign_order_id)
 JOIN recharge_campaign_versions v ON v.revision=o.revision
 GROUP BY r.ord,w.id`, pq.Array(users), pq.Array(keys), pq.Array(requests))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[int]*CampaignCharge)
	for rows.Next() {
		var i int
		var ch CampaignCharge
		if err = rows.Scan(&i, &ch.Gift, &ch.Balance, &ch.Absorbed, &ch.Name, &ch.Reason, &ch.Campaign); err != nil {
			return nil, err
		}
		out[i] = &ch
	}
	return out, rows.Err()
}
