package service

import (
	"encoding/json"
	"math"
	"slices"
	"strings"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/shopspring/decimal"
)

const (
	SettingKeyModelPlazaPricing = "model_plaza_pricing"
	plazaModesKey               = "model_plaza_modes"
)

// ExchangeRate is the administrator's CNY per USD reference, never a settlement rate.
type PlazaPricingSettings struct {
	Mode          string  `json:"mode"`
	AboveOfficial string  `json:"above_official"`
	ExchangeRate  float64 `json:"exchange_rate"`
	Precision     string  `json:"precision"`
}

func (p PlazaPricingSettings) Valid() bool {
	return (p.Mode == "actual" || p.Mode == "official") && (p.AboveOfficial == "show" || p.AboveOfficial == "official") &&
		(p.Precision == "decimal" || p.Precision == "significant") && (p.ExchangeRate == 0 || p.ExchangeRate >= 0.000001 && p.ExchangeRate <= 1e6)
}

func parsePlazaPricing(raw string) PlazaPricingSettings {
	var p PlazaPricingSettings
	if json.Unmarshal([]byte(raw), &p) != nil || !p.Valid() {
		return PlazaPricingSettings{Mode: "actual", AboveOfficial: "official", Precision: "decimal"}
	}
	return p
}

func validatePlazaModes(features map[string]any) error {
	raw, ok := features[plazaModesKey]
	if !ok {
		return nil
	}
	invalid := infraerrors.BadRequest("INVALID_PLAZA_MODES", "Invalid model plaza display policy")
	platforms, ok := raw.(map[string]any)
	if !ok {
		return invalid
	}
	for platform, values := range platforms {
		models, ok := values.(map[string]any)
		if !ok || strings.TrimSpace(platform) == "" {
			return invalid
		}
		for name, mode := range models {
			if name == "" || name != strings.ToLower(strings.TrimSpace(name)) || (mode != "actual" && mode != "official" && mode != "hidden") {
				return invalid
			}
		}
	}
	return nil
}

// An alias or a duplicate channel must not relax a restriction on the underlying price card.
func stricterPlazaMode(a, b string) string {
	for _, mode := range []string{"hidden", "official", "actual"} {
		if a == mode || b == mode {
			return mode
		}
	}
	return ""
}

// Build once per channel. Use the same literal, wildcard and fallback keys as
// lookupChannelPricingNormalized, including literal cards without an override.
func (c *Channel) plazaModeLookup() func(platform, name string) string {
	platforms, _ := c.FeaturesConfig[plazaModesKey].(map[string]any)
	if len(platforms) == 0 {
		return func(string, string) string { return "" }
	}
	cache := newEmptyChannelCache()
	exact := make(map[string]map[string]string)
	wildcards := make(map[string]map[string]string)
	for platform, raw := range platforms {
		models, _ := raw.(map[string]any)
		expandPricingToCache(cache, c, 0, platform)
		expandMappingToCache(cache, c, 0, platform)
		exact[platform] = make(map[string]string)
		wildcards[platform] = make(map[string]string)
		for pattern, value := range models {
			entry := toPricingModelEntry(pattern)
			index := exact[platform]
			if entry.wildcard {
				index = wildcards[platform]
			}
			mode, _ := value.(string)
			index[entry.prefix] = stricterPlazaMode(index[entry.prefix], mode)
		}
	}
	return func(platform, name string) string {
		if exact[platform] == nil {
			return ""
		}
		policy := func(model string) string {
			key := normalizeChannelPricingModelName(model)
			mode := exact[platform][key]
			for prefix, inherited := range wildcards[platform] {
				if strings.HasPrefix(key, prefix) {
					mode = stricterPlazaMode(mode, inherited)
				}
			}
			return mode
		}
		lookup := func(model string) string {
			mode := policy(model)
			if lookupPricingAcrossPlatforms(cache, 0, platform, model) != nil {
				return mode
			}
			if alias := normalizeKnownOpenAICodexModel(model); alias != "" && !strings.EqualFold(alias, model) {
				mode = stricterPlazaMode(mode, policy(alias))
				if lookupPricingAcrossPlatforms(cache, 0, platform, alias) != nil {
					return mode
				}
			}
			if base, ok := normalizePricingModelNameForLookup(model); ok {
				mode = stricterPlazaMode(mode, policy(base))
			}
			return mode
		}
		mode := lookup(name)
		target := lookupMappingAcrossPlatforms(cache, 0, platform, strings.ToLower(name))
		if target != "" && !strings.HasSuffix(target, "*") {
			mode = stricterPlazaMode(mode, lookup(target))
		}
		return mode
	}
}

// ReferenceGroups works on request-local copies after authorization. All returned
// local amounts are USD equivalents, not credits. No price pointers are mutated.
func (rt ModelPlazaRuntime) ReferenceGroups(groups []PlazaGroup, userRates map[int64]float64) []PlazaGroup {
	out := make([]PlazaGroup, 0, len(groups))
	for _, g := range groups {
		rate, ok := userRates[g.ID]
		if !ok {
			rate = g.RateMultiplier
		}
		models := make([]PlazaModel, 0, len(g.Models))
		hasToken := false
		for _, m := range g.Models {
			if m.DisplayMode == "hidden" {
				continue
			}
			mode := m.DisplayMode
			if mode == "" {
				mode = rt.Pricing.Mode
			}
			if mode != "actual" || g.SubscriptionType == SubscriptionTypeSubscription || rt.Pricing.ExchangeRate <= 0 || rt.RechargeMultiplier <= 0 {
				m.Pricing = nil
			} else if m.Pricing != nil {
				localRate := rate
				switch {
				case m.BillingUnit == "second" || (m.ModelType == "video" && m.BillingUnit == "request") || m.Pricing.BillingMode == BillingModeVideo:
					if g.VideoRateIndependent {
						localRate = math.Max(0, g.VideoRateMultiplier)
					}
				case m.Pricing.BillingMode == BillingModeImage || (m.ModelType == "image" && m.BillingUnit != "token"):
					if g.ImageRateIndependent {
						localRate = math.Max(0, g.ImageRateMultiplier)
					}
				}
				token := m.Pricing.BillingMode == BillingModeToken || m.Pricing.BillingMode == ""
				if m.DisplayMode == "" && rt.Pricing.AboveOfficial == "official" && rt.aboveOfficial(m, localRate) {
					m.Pricing = nil
				} else {
					m.Pricing = plazaScaledPricing(m.Pricing, localRate/rt.RechargeMultiplier/rt.Pricing.ExchangeRate)
					hasToken = hasToken || token
				}
			}
			if m.Pricing == nil {
				m.RequestTiers = nil
				m.TimePricing = nil
				m.LongContextBasis = ""
			}
			models = append(models, m)
		}
		if len(models) == 0 {
			continue
		}
		// Peak rates apply only to subscriptions, which never expose local prices.
		g.PeakRateEnabled, g.PeakRateMultiplier = false, 0
		g.PeakStart, g.PeakEnd = "", ""
		if !hasToken {
			g.LongContextPricingEnabled = false
		}
		g.Models = models
		out = append(out, g)
	}
	return out
}

// SystemReferencePricing derives the public USD equivalent from the official
// catalog only. DisplayMultiplier controls plaza prices when configured; otherwise
// the effective fee rate (including independent media rates) is used. Never use the
// channel's model price as a fallback.
func (rt ModelPlazaRuntime) SystemReferencePricing(m *PlazaModel, g *PlazaGroup, userRates map[int64]float64) *ChannelModelPricing {
	o := m.OfficialPricing
	if o == nil || g.SubscriptionType == SubscriptionTypeSubscription || rt.Pricing.ExchangeRate <= 0 || rt.RechargeMultiplier <= 0 {
		return nil
	}
	rate := g.DisplayMultiplier
	if rate <= 0 {
		var ok bool
		rate, ok = userRates[g.ID]
		if !ok {
			rate = g.RateMultiplier
		}
		switch {
		case m.ModelType == "image" && g.ImageRateIndependent:
			rate = g.ImageRateMultiplier
		case m.ModelType == "video" && g.VideoRateIndependent:
			rate = g.VideoRateMultiplier
		}
	}
	if rate < 0 {
		return nil
	}
	mode := BillingModeToken
	switch m.BillingUnit {
	case "image":
		mode = BillingModeImage
	case "second":
		mode = BillingModeVideo
	case "request":
		mode = BillingModePerRequest
	}
	pricing := plazaScaledPricing(&ChannelModelPricing{
		BillingMode: mode, InputPrice: o.InputPrice, OutputPrice: o.OutputPrice,
		CacheWritePrice: o.CacheWritePrice, CacheWrite1hPrice: o.CacheWrite1hPrice,
		CacheWrite12hPrice: o.CacheWrite12hPrice, CacheReadPrice: o.CacheReadPrice,
		Intervals: o.Intervals,
	}, rate/rt.RechargeMultiplier/rt.Pricing.ExchangeRate)
	// Mixed video tiers can be charged per request while the catalog is per second.
	for i := range pricing.Intervals {
		if slices.Contains(m.RequestTiers, pricing.Intervals[i].TierLabel) {
			pricing.Intervals[i].PerRequestPrice = nil
		}
	}
	return pricing
}

func plazaScaledPricing(p *ChannelModelPricing, factor float64) *ChannelModelPricing {
	q := p.Clone()
	scale := func(fields ...**float64) {
		for _, field := range fields {
			if *field != nil {
				v := **field * factor
				*field = &v
			}
		}
	}
	scale(&q.InputPrice, &q.OutputPrice, &q.CacheWritePrice, &q.CacheWrite1hPrice, &q.CacheWrite12hPrice, &q.CacheReadPrice, &q.ImageInputPrice, &q.ImageOutputPrice, &q.PerRequestPrice)
	for i := range q.Intervals {
		v := &q.Intervals[i]
		scale(&v.InputPrice, &v.OutputPrice, &v.CacheWritePrice, &v.CacheWrite1hPrice, &v.CacheWrite12hPrice, &v.CacheReadPrice, &v.PerRequestPrice)
	}
	return &q
}

// Compare in credits before display rounding. Each overlapping context range
// has constant prices, so checking each pair of intersecting tiers suffices.
func (rt ModelPlazaRuntime) aboveOfficial(m PlazaModel, rate float64) bool {
	p, o := m.Pricing, m.OfficialPricing
	if o == nil {
		return false
	}
	period, effort := 1.0, 1.0
	if m.TimePricing != nil {
		for _, v := range m.TimePricing.Periods {
			period = math.Max(period, v.Multiplier)
		}
	}
	for _, v := range p.ReasoningEffortMultipliers {
		effort = math.Max(effort, v)
	}
	d := decimal.NewFromFloat
	factor := d(rate).Mul(d(period)).Mul(d(effort))
	officialFactor := d(rt.RechargeMultiplier).Mul(d(rt.Pricing.ExchangeRate))
	if p.BillingMode != BillingModeToken && p.BillingMode != "" {
		// Only compare like-for-like media tiers. A flat card applies to every tier.
		for _, tier := range o.Intervals {
			if slices.Contains(m.RequestTiers, tier.TierLabel) {
				continue
			}
			price := plazaTierPrice(p, tier.TierLabel)
			if price != nil && tier.PerRequestPrice != nil && d(*price).Mul(factor).GreaterThan(d(*tier.PerRequestPrice).Mul(officialFactor)) {
				return true
			}
		}
		return false
	}
	local := p.Intervals
	if len(local) == 0 {
		local = []PricingInterval{{}}
	}
	catalog := o.Intervals
	if len(catalog) == 0 {
		catalog = []PricingInterval{{
			InputPrice: o.InputPrice, OutputPrice: o.OutputPrice,
			CacheWritePrice: o.CacheWritePrice, CacheWrite1hPrice: o.CacheWrite1hPrice,
			CacheWrite12hPrice: o.CacheWrite12hPrice, CacheReadPrice: o.CacheReadPrice,
		}}
	}
	for _, a := range local {
		for _, b := range catalog {
			if (a.MaxTokens != nil && *a.MaxTokens <= b.MinTokens) || (b.MaxTokens != nil && *b.MaxTokens <= a.MinTokens) {
				continue
			}
			higher := func(price, base, multiplier, official *float64) bool {
				if official == nil {
					return false
				}
				f := factor
				if price == nil {
					price = base
					if multiplier != nil {
						f = f.Mul(d(*multiplier))
					}
				}
				return price != nil && d(*price).Mul(f).GreaterThan(d(*official).Mul(officialFactor))
			}
			write1h, write12h := a.CacheWrite1hPrice, a.CacheWrite12hPrice
			if write1h == nil {
				write1h = a.CacheWritePrice
			}
			if write12h == nil && p.CacheWrite12hPrice != nil {
				write12h = a.CacheWritePrice
			}
			if higher(a.InputPrice, p.InputPrice, a.InputMultiplier, b.InputPrice) ||
				higher(a.OutputPrice, p.OutputPrice, a.OutputMultiplier, b.OutputPrice) ||
				higher(a.CacheWritePrice, p.CacheWritePrice, a.CacheWriteMultiplier, b.CacheWritePrice) ||
				higher(write1h, p.CacheWrite1hPrice, a.CacheWriteMultiplier, b.CacheWrite1hPrice) ||
				higher(write12h, p.CacheWrite12hPrice, a.CacheWriteMultiplier, b.CacheWrite12hPrice) ||
				higher(a.CacheReadPrice, p.CacheReadPrice, a.CacheReadMultiplier, b.CacheReadPrice) {
				return true
			}
		}
	}
	return false
}
