package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/shopspring/decimal"
)

type CampaignTier struct {
	Amount int64 `json:"amount"`
	Gift   int64 `json:"gift"`
}

type CampaignRules struct {
	Start      time.Time      `json:"start"`
	End        time.Time      `json:"end"`
	Days       int            `json:"days"`
	Percent    int            `json:"percent"`
	Multiplier float64        `json:"multiplier"`
	Budget     int64          `json:"budget,omitempty"`
	Groups     []int64        `json:"groups"`
	Tiers      []CampaignTier `json:"tiers"`
}

type RechargeCampaign struct {
	CampaignRules
	Revision          int64  `json:"revision"`
	Campaign          int64  `json:"campaign"`
	Locked            bool   `json:"locked"` // Published; only historical revisions are immutable.
	EndedEarly        bool   `json:"ended_early,omitempty"`
	HideKeys          bool   `json:"hide_keys"`
	HideOrders        bool   `json:"hide_orders"`
	HideSubscriptions bool   `json:"hide_subscriptions"`
	HideRedeem        bool   `json:"hide_redeem"`
	Enabled           bool   `json:"enabled"`
	Dashboard         bool   `json:"dashboard"`
	Checkout          bool   `json:"checkout"`
	Expanded          bool   `json:"expanded"`
	HideUsage         bool   `json:"hide_usage"`
	HideCountdown     bool   `json:"hide_countdown"`
	StartLabel        string `json:"start_label"`
	EndLabel          string `json:"end_label"`
	Preheat           bool   `json:"preheat"`
	Focus             int64  `json:"focus"`
	Theme             string `json:"theme"`
	Name              string `json:"name"`
	Title             string `json:"title"`
	Progress          string `json:"progress"`
	Cap               string `json:"cap"`
	Action            string `json:"action"`
	Intro             string `json:"intro"`
	Note              string `json:"note"`
	BeforeText        string `json:"before_text"`
	ClosedText        string `json:"closed_text"`
	DetailsText       string `json:"details_text"`
	WalletText        string `json:"wallet_text"`
}

func NewRechargeCampaign() RechargeCampaign {
	now := time.Now().In(time.FixedZone("CST", 8*3600))
	start := time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, now.Location())
	return RechargeCampaign{
		CampaignRules: CampaignRules{
			Start: start, End: start.AddDate(0, 0, 4), Days: 30, Percent: 30,
			Multiplier: 5, Groups: []int64{},
			Tiers: []CampaignTier{{20, 5}, {60, 18}, {100, 33}, {200, 68}, {500, 188}, {1000, 388}},
		},
		Dashboard: true, Checkout: true, Preheat: true, Focus: 100, Theme: "ruby",
		StartLabel: "距开始", EndLabel: "距结束",
		Name:        "累计充值礼",
		Title:       "累计充 {门槛} 送 {赠额}，最高送 {上限}",
		Progress:    "已充 {已充}，再充 {还差} 可再得 {再得}",
		Cap:         "已达到最高档，累计获赠 {已赠}",
		Action:      "去充值",
		Intro:       "赠金单独到账，仅限指定分组的文字请求。需保留足额普通余额，订阅、生图及视频不适用。",
		Note:        "仅统计活动期间成功的在线余额充值。购卡、卡密兑换和人工加款不计入累计。",
		BeforeText:  "活动开始后成功充值才计入累计。",
		ClosedText:  "已累计充值 {已充}，已获赠 {已赠}，既得赠金按批次有效期使用。",
		DetailsText: "查看档位和使用说明",
		WalletText:  "赠金明细",
	}
}

func (c RechargeCampaign) InWindow(at time.Time) bool { return !at.Before(c.Start) && at.Before(c.End) }

// Entitlement returns cumulative USD cents, never the sum of all tiers.
func (c RechargeCampaign) Entitlement(fen int64) int64 {
	for i := len(c.Tiers) - 1; i >= 0; i-- {
		t := c.Tiers[i]
		if fen >= t.Amount*100 {
			return c.tierCents(t)
		}
	}
	return 0
}

func (c RechargeCampaign) tierCents(t CampaignTier) int64 {
	return decimal.NewFromInt(t.Gift * 100).Mul(decimal.NewFromFloat(c.Multiplier)).Round(0).IntPart()
}

func campaignInvalid(msg string) error {
	return infraerrors.BadRequest("INVALID_RECHARGE_CAMPAIGN", msg)
}

func (c RechargeCampaign) validate() error {
	if c.Start.IsZero() || !c.Start.Before(c.End) || c.Days < 1 || c.Days > 365 || c.Percent < 1 || c.Percent > 99 || c.Multiplier <= 0 || c.Multiplier > 1000 || c.Budget < 0 || c.Budget > 1000000000 {
		return campaignInvalid("请检查起止时间、有效期（1–365 天）、倍率、预算及抵扣比例（1–99%）")
	}
	if c.Theme != "ruby" && c.Theme != "jade" || len(c.Tiers) == 0 || len(c.Tiers) > 12 || len(c.Groups) > 1000 {
		return campaignInvalid("主题无效或档位、分组数量超限")
	}
	var last CampaignTier
	focus := false
	for _, t := range c.Tiers {
		if t.Amount <= last.Amount || t.Gift <= last.Gift || t.Amount > 10000000 || t.Gift > 10000000 || c.tierCents(t) <= c.tierCents(last) {
			return campaignInvalid("门槛和奖励必须为严格递增的正整数")
		}
		focus = focus || c.Focus == t.Amount
		last = t
	}
	if !focus {
		return campaignInvalid("请选择主推档位")
	}
	if (c.Enabled || c.Locked) && (len(c.Groups) == 0 || c.Budget*100 < c.tierCents(last)) {
		return campaignInvalid("请选择普通分组并填写至少能覆盖一份最高档的美元预算")
	}
	for _, text := range []string{c.Name, c.Title, c.Action, c.Progress, c.Cap, c.Intro, c.Note, c.BeforeText, c.ClosedText, c.DetailsText, c.WalletText} {
		if strings.TrimSpace(text) == "" || len([]rune(text)) > 300 {
			return campaignInvalid("活动文案不能为空或超过 300 字")
		}
	}
	for _, label := range []string{c.StartLabel, c.EndLabel} {
		if len([]rune(label)) > 16 {
			return campaignInvalid("倒计时标签最多 16 字")
		}
	}
	for _, fields := range [][]string{
		{c.Title, "{门槛}", "{赠额}", "{上限}"},
		{c.Progress, "{已充}", "{还差}", "{再得}"},
		{c.Cap, "{已赠}"},
		{c.ClosedText, "{已充}", "{已赠}"},
	} {
		for _, k := range fields[1:] {
			if !strings.Contains(fields[0], k) {
				return campaignInvalid("文案缺少变量 " + k)
			}
		}
	}
	return nil
}

// Ent's transactional client exposes QueryContext, not QueryRowContext.
func campaignRow(ctx context.Context, db *dbent.Client, q string, args []any, dest ...any) error {
	rows, err := db.QueryContext(ctx, q, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	if !rows.Next() {
		if err = rows.Err(); err != nil {
			return err
		}
		return sql.ErrNoRows
	}
	if err = rows.Scan(dest...); err != nil {
		return err
	}
	return rows.Close()
}

func campaignAt(ctx context.Context, db *dbent.Client, at time.Time) (RechargeCampaign, error) {
	var c RechargeCampaign
	var raw []byte
	query := `SELECT config FROM recharge_campaign_versions ORDER BY revision DESC LIMIT 1`
	var args []any
	if !at.IsZero() {
		query = `SELECT config FROM recharge_campaign_versions WHERE effective_at <= $1 ORDER BY effective_at DESC, revision DESC LIMIT 1`
		args = []any{at}
	}
	err := campaignRow(ctx, db, query, args, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return c, nil
	}
	if err != nil {
		return c, err
	}
	err = json.Unmarshal(raw, &c)
	return c, err
}

func (s *PaymentService) campaignSettings(ctx context.Context) (PaymentConfig, error) {
	vals, err := s.configService.settingRepo.GetMultiple(ctx, []string{SettingPaymentEnabled, SettingBalancePayDisabled, SettingBalanceRechargeMult, SettingRechargeBonusMode})
	if err != nil {
		return PaymentConfig{}, err
	}
	return *s.configService.parsePaymentConfig(vals), nil
}

// Serialize publishing across instances; fulfillment uses the shared lock.
func lockCampaign(ctx context.Context, db *dbent.Client) error {
	_, err := db.ExecContext(ctx, `SELECT pg_advisory_xact_lock(2101268)`)
	return err
}

func (s *PaymentService) SaveRechargeCampaign(ctx context.Context, c RechargeCampaign) (RechargeCampaign, error) {
	var cfg PaymentConfig
	var err error
	if c.Enabled {
		cfg, err = s.campaignSettings(ctx)
		if err != nil {
			return c, err
		}
	}
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return c, err
	}
	defer tx.Rollback()
	db := tx.Client()
	if err = lockCampaign(ctx, db); err != nil {
		return c, err
	}
	old, err := campaignAt(ctx, db, time.Time{})
	if err != nil {
		return c, err
	}
	if old.Revision != c.Revision {
		return c, infraerrors.Conflict("STALE_CAMPAIGN", "配置已更新，请刷新后重试")
	}
	c.StartLabel = strings.TrimSpace(c.StartLabel)
	c.EndLabel = strings.TrimSpace(c.EndLabel)
	if c.StartLabel == "" {
		c.StartLabel = "距开始"
	}
	if c.EndLabel == "" {
		c.EndLabel = "距结束"
	}
	c.Revision++
	now := time.Now()
	c.Campaign = old.Campaign
	switch {
	case old.Locked && (old.EndedEarly || !now.Before(old.End)):
		endedAt := old.End
		if old.EndedEarly {
			if err = campaignRow(ctx, db, `SELECT effective_at FROM recharge_campaign_versions WHERE revision=$1`, []any{old.Revision}, &endedAt); err != nil {
				return c, err
			}
		}
		if c.EndedEarly || c.Locked || c.Start.Before(endedAt) {
			return c, campaignInvalid("本期已结束，请复用模板另开下一期")
		}
		c.Campaign++
	case c.EndedEarly:
		if !old.Locked || c.Enabled {
			return c, campaignInvalid("只能提前结束已发布的活动")
		}
		// A terminal action must never smuggle in unsaved rule changes.
		c = old
		c.Revision++
		c.Enabled, c.EndedEarly = false, true
	case old.Locked:
		c.Locked = true
		if !now.Before(old.Start) && !old.Start.Equal(c.Start) {
			return c, campaignInvalid("活动已经开始，不能修改开始时间")
		}
		if !now.Before(c.End) {
			return c, campaignInvalid("截止时间必须在未来，如需立即结束请使用提前结束")
		}
		if c.Budget < old.Budget {
			var enough bool
			if err = campaignRow(ctx, db, `SELECT issued <= $2 FROM recharge_campaign_budgets WHERE campaign=$1`, []any{c.Campaign, c.Budget}, &enough); err != nil {
				return c, err
			}
			if !enough {
				return c, campaignInvalid("预算不能低于本期累计已发放金额（含已过期、已收回赠金）")
			}
		}
	default:
		c.Locked = false
		if c.Campaign == 0 {
			c.Campaign++
		}
	}
	if c.Enabled {
		if !cfg.Enabled || cfg.BalanceDisabled {
			return c, campaignInvalid("请先在支付设置中开启并保存在线余额充值")
		}
		if cfg.RechargeBonusMode == RechargeBonusModeDiscount || !time.Now().Before(c.End) {
			return c, campaignInvalid("活动已结束或当前为折扣模式")
		}
		if c.Multiplier != normalizeBalanceRechargeMultiplier(cfg.BalanceRechargeMultiplier) {
			return c, campaignInvalid("倍率已变化，请核对支付设置")
		}
		c.Locked = true
	}
	if err = c.validate(); err != nil {
		return c, err
	}
	if !old.Locked || old.Campaign != c.Campaign || c.Enabled && !old.Enabled || !slices.Equal(old.Groups, c.Groups) {
		available, e := campaignGroups(ctx, db, 0)
		if e != nil {
			return c, e
		}
		for i, g := range c.Groups {
			if _, ok := available[g]; !ok || slices.Contains(c.Groups[:i], g) {
				return c, campaignInvalid("仅允许有效且不重复的普通余额分组")
			}
		}
	}
	raw, err := json.Marshal(c)
	if err != nil {
		return c, err
	}
	var effectiveAt time.Time
	err = campaignRow(ctx, db, `INSERT INTO recharge_campaign_versions(revision,campaign,config) VALUES($1,$2,$3) RETURNING effective_at`, []any{c.Revision, c.Campaign, string(raw)}, &effectiveAt)
	if err != nil {
		return c, err
	}
	// Validation may straddle a boundary. Roll back rather than publishing a stale edit.
	if old.Locked && old.Campaign == c.Campaign && (!effectiveAt.Before(old.End) || (!old.Start.Equal(c.Start) && !effectiveAt.Before(old.Start))) {
		return c, campaignInvalid("活动已开始或已结束，请刷新后重试")
	}
	if c.Locked && !effectiveAt.Before(c.End) {
		return c, campaignInvalid("活动已结束，请刷新后重试")
	}
	if !old.Locked || old.Campaign != c.Campaign {
		if _, err = db.ExecContext(ctx, `INSERT INTO recharge_campaign_budgets(campaign) VALUES($1) ON CONFLICT DO NOTHING`, c.Campaign); err != nil {
			return c, err
		}
	}
	return c, tx.Commit()
}

func campaignGroups(ctx context.Context, db *dbent.Client, uid int64) (map[int64]string, error) {
	rows, err := db.QueryContext(ctx, `SELECT g.id,g.name FROM groups g WHERE g.deleted_at IS NULL AND g.status='active' AND g.subscription_type='standard' AND NOT COALESCE((g.token_quota->>'enabled')::boolean,false)
 AND ($1::bigint=0 OR EXISTS(SELECT 1 FROM users u WHERE u.id=$1 AND ((NOT g.is_exclusive AND NOT u.restrict_public_groups) OR EXISTS(SELECT 1 FROM user_allowed_groups a WHERE a.user_id=u.id AND a.group_id=g.id))))`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	groups := map[int64]string{}
	for rows.Next() {
		var id int64
		var name string
		if err = rows.Scan(&id, &name); err != nil {
			return nil, err
		}
		groups[id] = name
	}
	return groups, rows.Err()
}
