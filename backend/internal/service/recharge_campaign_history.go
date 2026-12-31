package service

import (
	"context"
	"encoding/json"
	"math"
	"time"
)

type CampaignLedgerFilter struct {
	Start, End, Kind, AsOf string
	Page, PageSize         int
}

type CampaignLedgerEntry struct {
	Name      string     `json:"name"`
	Kind      string     `json:"kind"`
	OrderID   int64      `json:"order_id"`
	Amount    float64    `json:"amount"`
	CreatedAt time.Time  `json:"created_at"`
	APIKeyID  int64      `json:"api_key_id,omitempty"`
	RequestID string     `json:"request_id,omitempty"`
	GroupID   int64      `json:"group_id,omitempty"`
	ExpiresAt *time.Time `json:"expires_at,omitempty"`
	Revoked   float64    `json:"revoked,omitempty"`
}

type CampaignLedgerPage struct {
	AsOf  time.Time             `json:"as_of"`
	Items []CampaignLedgerEntry `json:"items"`
	Total int64                 `json:"total"`
}

// CampaignLedger reports positive grants and individual lot debits, not
// reconstructed charges. Both branches are scoped to the authenticated user.
func (s *PaymentService) CampaignLedger(ctx context.Context, uid int64, q CampaignLedgerFilter) (CampaignLedgerPage, error) {
	var out CampaignLedgerPage
	if uid <= 0 {
		return out, ErrUserNotFound
	}
	if q.PageSize < 1 || q.PageSize > 100 || q.Page < 1 || q.Page > math.MaxInt/q.PageSize || (q.Kind != "" && q.Kind != "grant" && q.Kind != "spend") {
		return out, campaignInvalid("请检查流水类型和分页参数")
	}
	zone := time.FixedZone("CST", 8*3600)
	var start, end, asOf *time.Time
	if q.AsOf != "" {
		d, err := time.Parse(time.RFC3339Nano, q.AsOf)
		if err != nil || d.Year() < 1 {
			return out, campaignInvalid("流水查询时间无效，请重新查询")
		}
		asOf = &d
	}
	for i, v := range []string{q.Start, q.End} {
		if v == "" {
			continue
		}
		d, err := time.ParseInLocation(time.DateOnly, v, zone)
		if err != nil || d.Year() < 1 {
			return out, campaignInvalid("请输入有效日期")
		}
		if i == 0 {
			start = &d
		} else {
			d = d.AddDate(0, 0, 1)
			end = &d
		}
	}
	if start != nil && end != nil && !start.Before(*end) {
		return out, campaignInvalid("开始日期不能晚于结束日期")
	}
	// Reuse the database time cutoff on later pages to exclude new charges.
	// Count and page share one statement snapshot. Join configuration only for
	// the requested page. Key and request break ties for same-batch spends.
	var raw []byte
	err := campaignRow(ctx, s.entClient, `WITH events AS NOT MATERIALIZED (
 SELECT 'grant' AS kind,order_id,created_at,granted AS amount,NULL::bigint AS group_id,NULL::text AS request_id,NULL::bigint AS api_key_id
 FROM recharge_campaign_orders WHERE user_id=$1 AND granted>0 AND ($2='' OR $2='grant')
 UNION ALL
 SELECT 'spend',order_id,created_at,amount,group_id,request_id,api_key_id
 FROM recharge_campaign_spends WHERE user_id=$1 AND ($2='' OR $2='spend')
 ), filtered AS NOT MATERIALIZED (
 SELECT * FROM events WHERE created_at <= LEAST($7::timestamptz,statement_timestamp()) AND ($3::timestamptz IS NULL OR created_at >= $3) AND ($4::timestamptz IS NULL OR created_at < $4)
 ), page AS (
 SELECT * FROM filtered ORDER BY created_at DESC,order_id DESC,kind,api_key_id,request_id LIMIT $5 OFFSET $6
 ) SELECT LEAST($7::timestamptz,statement_timestamp()), (SELECT COUNT(*) FROM filtered),COALESCE(json_agg(item ORDER BY item.created_at DESC,item.order_id DESC,item.kind,item.api_key_id,item.request_id),'[]')
 FROM (SELECT p.*,v.config->>'name' AS name,CASE WHEN p.kind='grant' THEN o.expires_at END AS expires_at,
 CASE WHEN p.kind='grant' THEN o.revoked END AS revoked
 FROM page p JOIN recharge_campaign_orders o ON o.order_id=p.order_id AND o.user_id=$1
 JOIN recharge_campaign_versions v ON v.revision=o.revision) item`, []any{uid, q.Kind, start, end, q.PageSize, (q.Page - 1) * q.PageSize, asOf}, &out.AsOf, &out.Total, &raw)
	if err != nil {
		return out, err
	}
	err = json.Unmarshal(raw, &out.Items)
	return out, err
}
