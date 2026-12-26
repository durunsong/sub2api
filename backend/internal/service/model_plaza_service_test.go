//go:build unit

package service

import (
	"context"
	"errors"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

// newPlazaService 构造 ListGroups 测试用的 ModelPlazaService（不接计费服务：展示定价原样透传）。
func newPlazaService(channels []Channel, groups []Group, pricing *PricingService) *ModelPlazaService {
	repo := &mockChannelRepository{
		listAllFn: func(ctx context.Context) ([]Channel, error) { return channels, nil },
	}
	return NewModelPlazaService(repo, &stubGroupRepoForAvailable{activeGroups: groups}, pricing, nil, nil)
}

func plazaPricedChannel(id int64, name string, groupIDs []int64, platform string, models ...string) Channel {
	return Channel{
		ID:       id,
		Name:     name,
		Status:   StatusActive,
		GroupIDs: groupIDs,
		ModelPricing: []ChannelModelPricing{{
			Platform:    platform,
			Models:      models,
			BillingMode: BillingModeToken,
			InputPrice:  testPtrFloat64(3e-6),
			OutputPrice: testPtrFloat64(1.5e-5),
		}},
	}
}

func TestListPlazaGroups_GroupCentricAggregation(t *testing.T) {
	// 两个渠道挂同一分组:模型并入同一 PlazaGroup;无模型的分组不返回。
	channels := []Channel{
		plazaPricedChannel(1, "chA", []int64{10}, "anthropic", "claude-sonnet"),
		plazaPricedChannel(2, "chB", []int64{10}, "anthropic", "claude-opus"),
	}
	groups := []Group{
		{ID: 10, Name: "g-main", Description: "desc", Platform: "anthropic", RateMultiplier: 1},
		{ID: 20, Name: "g-empty", Platform: "anthropic", RateMultiplier: 0.5},
	}
	svc := newPlazaService(channels, groups, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1, "无模型的分组不应返回")
	require.Equal(t, int64(10), out[0].ID)
	require.Equal(t, "desc", out[0].Description)
	require.Len(t, out[0].Models, 2)
	// 组内模型按名称排序
	require.Equal(t, "claude-opus", out[0].Models[0].Name)
	require.Equal(t, "claude-sonnet", out[0].Models[1].Name)
}

func TestListPlazaGroups_Fable51HasNoImplicitReasoningMultiplier(t *testing.T) {
	ch := plazaPricedChannel(1, "ch", []int64{10}, "anthropic", "claude-fable-5-1")
	svc := newPlazaService([]Channel{ch}, []Group{{ID: 10, Platform: "anthropic"}}, nil)
	groups, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, groups, 1)
	require.Len(t, groups[0].Models, 1)
	require.Empty(t, groups[0].Models[0].Pricing.ReasoningEffortMultipliers)
}

func TestListPlazaGroups_DedupFirstWinsWithPricingUpgrade(t *testing.T) {
	// 同名模型:先见者胜;仅当已存条目无定价而新条目有定价时升级替换。
	unpriced := Channel{
		ID: 1, Name: "alpha", Status: StatusActive, GroupIDs: []int64{10},
		// mapping-only → SupportedModels 产出无定价条目
		ModelMapping: map[string]map[string]string{
			"anthropic": {"claude-sonnet": "claude-sonnet"},
		},
	}
	priced := plazaPricedChannel(2, "beta", []int64{10}, "anthropic", "claude-sonnet")
	groups := []Group{{ID: 10, Name: "g", Platform: "anthropic", RateMultiplier: 1}}

	// alpha(无价)按名称序先于 beta(有价):先见者无价,应被有价条目升级。
	svc := newPlazaService([]Channel{priced, unpriced}, groups, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	require.Len(t, out[0].Models, 1)
	require.NotNil(t, out[0].Models[0].Pricing, "无价条目应被有价条目升级")
	require.NotNil(t, out[0].Models[0].Pricing.InputPrice)
}

func TestListPlazaGroups_PlatformIsolation(t *testing.T) {
	// 渠道同时有 anthropic/openai 定价,anthropic 分组只应看到 anthropic 模型。
	ch := Channel{
		ID: 1, Name: "multi", Status: StatusActive, GroupIDs: []int64{10, 20},
		ModelPricing: []ChannelModelPricing{
			{Platform: "anthropic", Models: []string{"claude-sonnet"}, InputPrice: testPtrFloat64(3e-6)},
			{Platform: "openai", Models: []string{"gpt-5"}, InputPrice: testPtrFloat64(2e-6)},
		},
	}
	groups := []Group{
		{ID: 10, Name: "g-claude", Platform: "anthropic", RateMultiplier: 1},
		{ID: 20, Name: "g-gpt", Platform: "openai", RateMultiplier: 1},
	}
	svc := newPlazaService([]Channel{ch}, groups, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 2)
	byName := map[string][]PlazaModel{}
	for _, g := range out {
		byName[g.Name] = g.Models
	}
	require.Len(t, byName["g-claude"], 1)
	require.Equal(t, "claude-sonnet", byName["g-claude"][0].Name)
	require.Len(t, byName["g-gpt"], 1)
	require.Equal(t, "gpt-5", byName["g-gpt"][0].Name)
}

func TestListPlazaGroups_CompositeIncludesConfiguredConcretePlatforms(t *testing.T) {
	anthropicPrice := 3e-6
	openAIPrice := 2e-6
	ch := Channel{
		ID: 1, Name: "multi", Status: StatusActive, GroupIDs: []int64{10},
		ModelPricing: []ChannelModelPricing{
			{Platform: PlatformAnthropic, Models: []string{"shared-model"}, InputPrice: &anthropicPrice},
			{Platform: PlatformOpenAI, Models: []string{"shared-model"}, InputPrice: &openAIPrice},
			{Platform: "", Models: []string{"empty-platform"}},
			{Platform: PlatformComposite, Models: []string{"nested-composite"}},
			{Platform: "unknown-platform", Models: []string{"unknown-platform"}},
		},
	}
	groups := []Group{{ID: 10, Name: "composite", Platform: PlatformComposite, RateMultiplier: 1}}

	out, err := newPlazaService([]Channel{ch}, groups, nil).ListGroups(context.Background())

	require.NoError(t, err)
	require.Len(t, out, 1)
	require.Len(t, out[0].Models, 2, "only concrete platforms are included and same-named models remain distinct")
	require.Equal(t, PlatformAnthropic, out[0].Models[0].Platform)
	require.Equal(t, PlatformOpenAI, out[0].Models[1].Platform)
	require.InDelta(t, anthropicPrice, *out[0].Models[0].Pricing.InputPrice, 1e-12)
	require.InDelta(t, openAIPrice, *out[0].Models[1].Pricing.InputPrice, 1e-12)
}

func TestListPlazaGroups_CompositeAndOrdinaryGroupsDoNotLeakPlatforms(t *testing.T) {
	ch := Channel{
		ID: 1, Name: "multi", Status: StatusActive, GroupIDs: []int64{10, 20},
		ModelPricing: []ChannelModelPricing{
			{Platform: PlatformAnthropic, Models: []string{"claude-sonnet"}, InputPrice: testPtrFloat64(3e-6)},
			{Platform: PlatformOpenAI, Models: []string{"gpt-5"}, InputPrice: testPtrFloat64(2e-6)},
		},
	}
	groups := []Group{
		{ID: 10, Name: "anthropic-only", Platform: PlatformAnthropic, RateMultiplier: 1},
		{ID: 20, Name: "composite", Platform: PlatformComposite, RateMultiplier: 1},
	}

	out, err := newPlazaService([]Channel{ch}, groups, nil).ListGroups(context.Background())

	require.NoError(t, err)
	require.Len(t, out, 2)
	byName := map[string]PlazaGroup{}
	for _, group := range out {
		byName[group.Name] = group
	}
	require.Len(t, byName["anthropic-only"].Models, 1)
	require.Equal(t, []PlazaModel{{
		ModelType: "text", BillingUnit: "token", Name: "claude-sonnet", Platform: PlatformAnthropic, Pricing: byName["anthropic-only"].Models[0].Pricing,
	}}, byName["anthropic-only"].Models)
	require.Len(t, byName["composite"].Models, 2)
	require.Equal(t, []string{"claude-sonnet", "gpt-5"}, []string{
		byName["composite"].Models[0].Name,
		byName["composite"].Models[1].Name,
	})
	require.Equal(t, []string{PlatformAnthropic, PlatformOpenAI}, []string{
		byName["composite"].Models[0].Platform,
		byName["composite"].Models[1].Platform,
	})
}

func TestListPlazaGroups_InactiveChannelSkipped(t *testing.T) {
	inactive := plazaPricedChannel(1, "off", []int64{10}, "anthropic", "claude-sonnet")
	inactive.Status = "inactive"
	groups := []Group{{ID: 10, Name: "g", Platform: "anthropic", RateMultiplier: 1}}
	svc := newPlazaService([]Channel{inactive}, groups, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Empty(t, out)
}

func TestListPlazaGroups_GlobalPricingDoesNotAddChannelUnsupportedModels(t *testing.T) {
	channel := plazaPricedChannel(1, "active", []int64{10}, PlatformAnthropic, "claude-sonnet")
	pricing := newStubPricingServiceFromMap(map[string]*LiteLLMModelPricing{
		"claude-sonnet":             {Mode: "chat", InputCostPerToken: 3e-6, OutputCostPerToken: 1.5e-5},
		"not-configured-on-channel": {Mode: "chat", InputCostPerToken: 1e-6, OutputCostPerToken: 2e-6},
	})
	svc := newPlazaService([]Channel{channel}, []Group{{ID: 10, Name: "g", Platform: PlatformAnthropic}}, pricing)

	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	require.Len(t, out[0].Models, 1)
	require.Equal(t, []string{"claude-sonnet"}, []string{out[0].Models[0].Name})
}

func TestListPlazaGroups_CatalogIgnoresGroupInvocationAllowlist(t *testing.T) {
	channel := plazaPricedChannel(1, "active", []int64{10}, PlatformAnthropic, "claude-sonnet", "claude-opus")
	group := Group{
		ID: 10, Name: "g", Platform: PlatformAnthropic,
		ModelAllowlist: GroupModelAllowlist{Enabled: true, Models: []string{"claude-sonnet"}},
	}
	svc := newPlazaService([]Channel{channel}, []Group{group}, nil)

	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	require.Len(t, out[0].Models, 2)
	require.Equal(t, []string{"claude-opus", "claude-sonnet"}, []string{
		out[0].Models[0].Name,
		out[0].Models[1].Name,
	})
}

func TestListPlazaGroups_SortedByDisplayMultiplierAsc(t *testing.T) {
	channels := []Channel{
		plazaPricedChannel(1, "ch", []int64{10, 20, 30}, "anthropic", "claude-sonnet"),
	}
	groups := []Group{
		{ID: 10, Name: "b-standard", Platform: "anthropic", RateMultiplier: 1, DisplayMultiplier: 0.21},
		{ID: 20, Name: "a-standard", Platform: "anthropic", RateMultiplier: 1, DisplayMultiplier: 0.21},
		{ID: 30, Name: "cheap", Platform: "anthropic", RateMultiplier: 5, DisplayMultiplier: 0.2},
	}
	svc := newPlazaService(channels, groups, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 3)
	require.Equal(t, "cheap", out[0].Name, "倍率低者在前")
	require.Equal(t, "a-standard", out[1].Name, "同倍率按名称")
	require.Equal(t, "b-standard", out[2].Name)
}

func TestListPlazaGroups_OfficialPricingFill(t *testing.T) {
	pricingSvc := newStubPricingServiceFromMap(map[string]*LiteLLMModelPricing{
		"claude-sonnet": {
			Mode:                                "chat",
			InputCostPerToken:                   3e-6,
			OutputCostPerToken:                  1.5e-5,
			CacheCreationInputTokenCost:         3.75e-6,
			CacheCreationInputTokenCostAbove1hr: 6e-6,
			CacheReadInputTokenCost:             3e-7,
		},
		"token-absent": {Mode: "image_generation", TokenPricingAbsent: true, OutputCostPerImage: 0.04},
		"gpt-image-2":  {Mode: "image_generation", InputCostPerImageToken: 8e-6, OutputCostPerImageToken: 30e-6},
	})
	channels := []Channel{
		plazaPricedChannel(1, "ch", []int64{10}, "anthropic", "claude-sonnet", "unknown-model", "token-absent"),
	}
	groups := []Group{{ID: 10, Name: "g", Platform: "anthropic", RateMultiplier: 1}}
	svc := newPlazaService(channels, groups, pricingSvc)
	// 官方价与计费同源：需要计费服务与解析器（官方参考不查渠道，解析器无需渠道服务）。
	svc.billingService = NewBillingService(&config.Config{}, pricingSvc)
	svc.resolver = NewModelPricingResolver(nil, svc.billingService)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	require.Len(t, out[0].Models, 3)

	byName := map[string]PlazaModel{}
	for _, m := range out[0].Models {
		byName[m.Name] = m
	}
	// 命中:填充完整官方价(含 1h 缓存写入)
	official := byName["claude-sonnet"].OfficialPricing
	require.NotNil(t, official)
	require.InDelta(t, 3e-6, *official.InputPrice, 1e-12)
	require.InDelta(t, 6e-6, *official.CacheWrite1hPrice, 1e-12)
	require.InDelta(t, 3e-7, *official.CacheReadPrice, 1e-12)
	// 未命中:nil(GetModelPricing 的 claude 系列模糊匹配对非 claude 名不生效)
	require.Nil(t, byName["unknown-model"].OfficialPricing)
	// TokenPricingAbsent 条目不作为官方 token 价展示
	require.Nil(t, byName["token-absent"].OfficialPricing)
}

func TestListPlazaGroups_KimiK32FlashReferenceIgnoresGroupOverride(t *testing.T) {
	const model = "kimi-k3.2-flash"
	ch := plazaPricedChannel(1, "ch", []int64{10}, PlatformKimi, model)
	group := Group{
		ID: 10, Platform: PlatformKimi, RateMultiplier: 4, DisplayMultiplier: 0.3,
		ModelPricing: []ChannelModelPricing{{Models: []string{model}, BillingMode: BillingModeToken, InputPrice: testPtrFloat64(5e-6)}},
	}
	svc := newPlazaServiceWithBilling([]Channel{ch}, []Group{group}, map[int64]string{10: PlatformKimi}, nil)
	groups, err := svc.ListGroups(t.Context())
	require.NoError(t, err)
	require.Len(t, groups, 1)
	require.Len(t, groups[0].Models, 1)
	m := &groups[0].Models[0]
	require.NotNil(t, m.Pricing)
	require.InDelta(t, 5e-6, *m.Pricing.InputPrice, 1e-15)
	require.NotNil(t, m.OfficialPricing)
	require.InDelta(t, 0.30e-6, *m.OfficialPricing.InputPrice, 1e-15)
	rt := ModelPlazaRuntime{Pricing: PlazaPricingSettings{ExchangeRate: 6}, RechargeMultiplier: 5}
	ref := rt.SystemReferencePricing(m, &groups[0], nil)
	require.NotNil(t, ref)
	require.InDelta(t, 3e-9, *ref.InputPrice, 1e-15)
	require.InDelta(t, 12e-9, *ref.OutputPrice, 1e-15)
	require.InDelta(t, 6e-11, *ref.CacheReadPrice, 1e-15)
}

func TestLookupOfficialPricingIncludesImageTokenRates(t *testing.T) {
	pricing := newStubPricingServiceFromMap(map[string]*LiteLLMModelPricing{
		"gpt-image-2": {Mode: "image_generation", InputCostPerImageToken: 8e-6, OutputCostPerImageToken: 30e-6},
	})
	svc := newPlazaService(nil, nil, pricing)
	svc.billingService = NewBillingService(&config.Config{}, pricing)
	got := svc.lookupOfficialPricing(context.Background(), "gpt-image-2", map[string]*PlazaOfficialPricing{})
	require.NotNil(t, got)
	require.InDelta(t, 8e-6, *got.ImageInputPrice, 1e-15)
	require.InDelta(t, 30e-6, *got.ImageOutputPrice, 1e-15)
}

func TestListPlazaGroups_GroupImagePriceOverridesChannelPricing(t *testing.T) {
	// 图片计费模型:档位价按实收口径合成(分组图片价 > 渠道档位价 > 渠道默认按次价),
	// 分组独立倍率字段透传;未配图片价的分组保持渠道定价原样。
	perReq := 0.2
	tier4K := 0.3
	imgPrice := 0.02
	channels := []Channel{{
		ID: 1, Name: "img-ch", Status: StatusActive, GroupIDs: []int64{10, 20},
		ModelPricing: []ChannelModelPricing{{
			Platform:        "openai",
			Models:          []string{"gpt-image-2"},
			BillingMode:     BillingModeImage,
			PerRequestPrice: &perReq,
			Intervals:       []PricingInterval{{TierLabel: "4K", PerRequestPrice: &tier4K}},
		}},
	}}
	groups := []Group{
		{ID: 10, Name: "g-media", Platform: "openai", RateMultiplier: 1,
			ImagePrice1K: &imgPrice, ImageRateIndependent: true, ImageRateMultiplier: 1,
			VideoRateIndependent: true, VideoRateMultiplier: 0.7},
		{ID: 20, Name: "g-plain", Platform: "openai", RateMultiplier: 0.1},
	}
	svc := newPlazaService(channels, groups, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 2)
	byName := map[string]PlazaGroup{}
	for _, g := range out {
		byName[g.Name] = g
	}

	media := byName["g-media"]
	require.True(t, media.ImageRateIndependent)
	require.True(t, media.VideoRateIndependent)
	require.InDelta(t, 0.7, media.VideoRateMultiplier, 1e-9)
	require.InDelta(t, 1.0, media.ImageRateMultiplier, 1e-9)
	require.Len(t, media.Models, 1)
	p := media.Models[0].Pricing
	require.NotNil(t, p)
	require.Len(t, p.Intervals, 3)
	tierPrices := map[string]float64{}
	for _, iv := range p.Intervals {
		require.NotNil(t, iv.PerRequestPrice)
		tierPrices[iv.TierLabel] = *iv.PerRequestPrice
	}
	require.InDelta(t, 0.02, tierPrices["1K"], 1e-9, "1K 用分组图片价")
	require.InDelta(t, 0.2, tierPrices["2K"], 1e-9, "2K 分组未配,回落渠道默认按次价")
	require.InDelta(t, 0.3, tierPrices["4K"], 1e-9, "4K 分组未配,回落渠道档位价")

	plain := byName["g-plain"]
	require.False(t, plain.ImageRateIndependent)
	require.False(t, plain.VideoRateIndependent)
	require.Len(t, plain.Models, 1)
	pp := plain.Models[0].Pricing
	require.NotNil(t, pp)
	require.Len(t, pp.Intervals, 1, "未配分组图片价:渠道定价原样")
	require.InDelta(t, 0.2, *pp.PerRequestPrice, 1e-9)

	// 合成为克隆,渠道原始定价不被修改
	require.Len(t, channels[0].ModelPricing[0].Intervals, 1)
}

func TestListPlazaGroups_GroupModelImagePricingWinsOverGroupImageTiers(t *testing.T) {
	groupImage1K, groupImage2K, groupImage4K := 0.05, 0.055, 0.06
	model1K, model2K, model4K := 0.05, 0.075, 0.1
	channels := []Channel{{
		ID: 1, Name: "img-ch", Status: StatusActive, GroupIDs: []int64{10},
		ModelPricing: []ChannelModelPricing{{
			Platform:        "openai",
			Models:          []string{"yeahzi-image"},
			BillingMode:     BillingModeImage,
			PerRequestPrice: testPtrFloat64(0.2),
		}},
	}}
	groups := []Group{{
		ID: 10, Name: "g", Platform: "openai", RateMultiplier: 1,
		ImagePrice1K: &groupImage1K, ImagePrice2K: &groupImage2K, ImagePrice4K: &groupImage4K,
		ModelPricing: []ChannelModelPricing{{
			Platform:        "openai",
			Models:          []string{"yeahzi-image"},
			BillingMode:     BillingModeImage,
			PerRequestPrice: testPtrFloat64(0.1),
			Intervals: []PricingInterval{
				{TierLabel: "1K", PerRequestPrice: &model1K},
				{TierLabel: "2K", PerRequestPrice: &model2K},
				{TierLabel: "4K", PerRequestPrice: &model4K},
			},
		}},
	}}

	out, err := newPlazaService(channels, groups, nil).ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	require.Len(t, out[0].Models, 1)
	p := out[0].Models[0].Pricing
	require.Equal(t, BillingModeImage, p.BillingMode)
	require.Len(t, p.Intervals, 3)
	tierPrices := map[string]float64{}
	for _, iv := range p.Intervals {
		require.NotNil(t, iv.PerRequestPrice)
		tierPrices[iv.TierLabel] = *iv.PerRequestPrice
	}
	require.InDelta(t, 0.05, tierPrices["1K"], 1e-9)
	require.InDelta(t, 0.075, tierPrices["2K"], 1e-9)
	require.InDelta(t, 0.1, tierPrices["4K"], 1e-9)
}

func TestListPlazaGroups_GroupModelFlatImagePriceWinsOverGroupImageTiers(t *testing.T) {
	groupPrice := 0.2
	channels := []Channel{{
		ID: 1, Name: "img-ch", Status: StatusActive, GroupIDs: []int64{10},
		ModelPricing: []ChannelModelPricing{{
			Platform: "openai", Models: []string{"gemini-3.1-flash-lite-image"},
			BillingMode: BillingModeImage, PerRequestPrice: testPtrFloat64(0.2),
		}},
	}}
	groups := []Group{{
		ID: 10, Name: "g", Platform: "openai", RateMultiplier: 1,
		ImagePrice1K: &groupPrice,
		ModelPricing: []ChannelModelPricing{{
			Platform: "openai", Models: []string{"gemini-3.1-flash-lite-image"},
			BillingMode: BillingModeImage, PerRequestPrice: testPtrFloat64(0.1),
		}},
	}}

	out, err := newPlazaService(channels, groups, nil).ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	p := out[0].Models[0].Pricing
	require.Equal(t, BillingModeImage, p.BillingMode)
	require.NotNil(t, p.PerRequestPrice)
	require.InDelta(t, 0.1, *p.PerRequestPrice, 1e-9)
	require.Empty(t, p.Intervals, "模型级固定价不应被分组图片档位覆盖")
}

func TestListPlazaGroups_GroupImagePriceIgnoredForNonImageModes(t *testing.T) {
	// token 模式定价不受分组图片价影响。
	imgPrice := 0.02
	channels := []Channel{plazaPricedChannel(1, "ch", []int64{10}, "openai", "gpt-5")}
	groups := []Group{{ID: 10, Name: "g", Platform: "openai", RateMultiplier: 1, ImagePrice1K: &imgPrice}}
	svc := newPlazaService(channels, groups, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	p := out[0].Models[0].Pricing
	require.NotNil(t, p)
	require.Empty(t, p.Intervals)
	require.NotNil(t, p.InputPrice)
	require.Nil(t, p.PerRequestPrice)
}

func TestListPlazaGroups_Image8KTierShownOnlyWhenExplicitlyPriced(t *testing.T) {
	p1K, p2K, p4K, p8K := 0.03, 0.05, 0.11, 0.34
	ch8K := 0.35

	t.Run("hides 8K when neither group nor channel configures 8K", func(t *testing.T) {
		channels := []Channel{{
			ID: 1, Name: "img-ch", Status: StatusActive, GroupIDs: []int64{10},
			ModelPricing: []ChannelModelPricing{{
				Platform:        PlatformGemini,
				Models:          []string{"gemini-3-pro-image"},
				BillingMode:     BillingModeImage,
				PerRequestPrice: testPtrFloat64(0.134),
			}},
		}}
		groups := []Group{{
			ID: 10, Name: "g", Platform: PlatformGemini, RateMultiplier: 1,
			ImagePrice1K: &p1K, ImagePrice2K: &p2K, ImagePrice4K: &p4K,
		}}

		out, err := newPlazaService(channels, groups, nil).ListGroups(context.Background())
		require.NoError(t, err)
		require.Len(t, out, 1)
		p := out[0].Models[0].Pricing
		require.Len(t, p.Intervals, 3)
		labels := []string{p.Intervals[0].TierLabel, p.Intervals[1].TierLabel, p.Intervals[2].TierLabel}
		require.Equal(t, []string{"1K", "2K", "4K"}, labels)
	})

	t.Run("shows 8K when group configures ImagePrice8K", func(t *testing.T) {
		channels := []Channel{{
			ID: 1, Name: "img-ch", Status: StatusActive, GroupIDs: []int64{10},
			ModelPricing: []ChannelModelPricing{{
				Platform:        PlatformGemini,
				Models:          []string{"gemini-nano-banana-3"},
				BillingMode:     BillingModeImage,
				PerRequestPrice: testPtrFloat64(0.05),
			}},
		}}
		groups := []Group{{
			ID: 10, Name: "g", Platform: PlatformGemini, RateMultiplier: 1,
			ImagePrice1K: &p1K, ImagePrice2K: &p2K, ImagePrice4K: &p4K, ImagePrice8K: &p8K,
		}}

		out, err := newPlazaService(channels, groups, nil).ListGroups(context.Background())
		require.NoError(t, err)
		p := out[0].Models[0].Pricing
		require.Len(t, p.Intervals, 4)
		require.Equal(t, "8K", p.Intervals[3].TierLabel)
		require.InDelta(t, 0.34, *p.Intervals[3].PerRequestPrice, 1e-9)
		official := out[0].Models[0].OfficialPricing
		require.NotNil(t, official)
		require.Len(t, official.Intervals, 4)
		require.Equal(t, "8K", official.Intervals[3].TierLabel)
		require.InDelta(t, 0.3402, *official.Intervals[3].PerRequestPrice, 1e-9)
		groups[0].ImagePrice8K = nil
		out, err = newPlazaService(channels, groups, nil).ListGroups(context.Background())
		require.NoError(t, err)
		require.Len(t, out[0].Models[0].OfficialPricing.Intervals, 3)
	})

	t.Run("shows channel 8K when channel interval configures 8K and group overrides it when set", func(t *testing.T) {
		channels := []Channel{{
			ID: 1, Name: "img-ch", Status: StatusActive, GroupIDs: []int64{10, 11},
			ModelPricing: []ChannelModelPricing{{
				Platform:        PlatformGemini,
				Models:          []string{"gemini-nano-banana-3"},
				BillingMode:     BillingModeImage,
				PerRequestPrice: testPtrFloat64(0.05),
				Intervals: []PricingInterval{
					{TierLabel: "8K", PerRequestPrice: &ch8K},
				},
			}},
		}}
		groups := []Group{
			{ID: 10, Name: "g-channel-8k", Platform: PlatformGemini, RateMultiplier: 1, ImagePrice1K: &p1K},
			{ID: 11, Name: "g-group-8k", Platform: PlatformGemini, RateMultiplier: 1, ImagePrice1K: &p1K, ImagePrice8K: &p8K},
		}

		out, err := newPlazaService(channels, groups, nil).ListGroups(context.Background())
		require.NoError(t, err)
		require.Len(t, out, 2)
		byName := map[string]*ChannelModelPricing{}
		for _, g := range out {
			byName[g.Name] = g.Models[0].Pricing
		}
		require.Len(t, byName["g-channel-8k"].Intervals, 4)
		require.Equal(t, "8K", byName["g-channel-8k"].Intervals[3].TierLabel)
		require.InDelta(t, 0.35, *byName["g-channel-8k"].Intervals[3].PerRequestPrice, 1e-9)

		require.Len(t, byName["g-group-8k"].Intervals, 4)
		require.Equal(t, "8K", byName["g-group-8k"].Intervals[3].TierLabel)
		require.InDelta(t, 0.34, *byName["g-group-8k"].Intervals[3].PerRequestPrice, 1e-9)
	})
}

func TestListPlazaGroups_RepoErrorsPropagate(t *testing.T) {
	sentinel := errors.New("boom")
	repo := &mockChannelRepository{
		listAllFn: func(ctx context.Context) ([]Channel, error) { return nil, sentinel },
	}
	svc := NewModelPlazaService(repo, &stubGroupRepoForAvailable{}, nil, nil, nil)
	out, err := svc.ListGroups(context.Background())
	require.Nil(t, out)
	require.ErrorIs(t, err, sentinel)

	svc2 := NewModelPlazaService(
		&mockChannelRepository{listAllFn: func(ctx context.Context) ([]Channel, error) { return nil, nil }},
		&stubGroupRepoForAvailable{listActiveErr: sentinel},
		nil, nil, nil,
	)
	out2, err2 := svc2.ListGroups(context.Background())
	require.Nil(t, out2)
	require.ErrorIs(t, err2, sentinel)
}

// newPlazaServiceWithBilling 构造接入计费服务与解析器的广场服务：解析器的渠道服务与广场共用同一份渠道数据。
func newPlazaServiceWithBilling(channels []Channel, groups []Group, groupPlatforms map[int64]string, catalog *PricingService) *ModelPlazaService {
	repo := &mockChannelRepository{
		listAllFn: func(ctx context.Context) ([]Channel, error) { return channels, nil },
		getGroupPlatformsFn: func(ctx context.Context, _ []int64) (map[int64]string, error) {
			return groupPlatforms, nil
		},
	}
	cs := NewChannelService(repo, nil, nil, nil, nil)
	bs := NewBillingService(&config.Config{}, catalog)
	return NewModelPlazaService(repo, &stubGroupRepoForAvailable{activeGroups: groups}, catalog, bs, NewModelPricingResolver(cs, bs))
}

func plazaModelsByName(models []PlazaModel) map[string]PlazaModel {
	out := make(map[string]PlazaModel, len(models))
	for _, m := range models {
		out[m.Name] = m
	}
	return out
}

func TestListGroups_TokenLadderFollowsGroupToggle(t *testing.T) {
	// 同一渠道挂开启/关闭阶梯的两个分组：实付档位随分组开关，官方阶梯不受影响。
	channels := []Channel{{
		ID: 1, Name: "ch", Status: StatusActive, GroupIDs: []int64{10, 20},
		ModelPricing: []ChannelModelPricing{{Platform: PlatformOpenAI, Models: []string{"gpt-5.4"}, BillingMode: BillingModeToken}},
	}}
	groups := []Group{
		{ID: 10, Name: "on", Platform: PlatformOpenAI, RateMultiplier: 1, LongContextPricingEnabled: true},
		{ID: 20, Name: "off", Platform: PlatformOpenAI, RateMultiplier: 2, LongContextPricingEnabled: false},
	}
	svc := newPlazaServiceWithBilling(channels, groups, map[int64]string{10: PlatformOpenAI, 20: PlatformOpenAI},
		newStubPricingServiceFromJSON(t, openAILadderCatalogJSON))
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 2)

	on, off := out[0], out[1]
	if on.ID != 10 {
		on, off = off, on
	}
	require.True(t, on.LongContextPricingEnabled)
	require.False(t, off.LongContextPricingEnabled)

	onModel := on.Models[0]
	require.Equal(t, ContextPricingBasisWholeRequest, onModel.LongContextBasis)
	require.Len(t, onModel.Pricing.Intervals, 2)
	require.Equal(t, "≤272K", onModel.Pricing.Intervals[0].TierLabel)
	require.Equal(t, ">272K", onModel.Pricing.Intervals[1].TierLabel)
	require.InDelta(t, 2.5e-6, *onModel.Pricing.InputPrice, 1e-15)
	require.InDelta(t, 5e-6, *onModel.Pricing.Intervals[1].InputPrice, 1e-15)
	require.InDelta(t, 22.5e-6, *onModel.Pricing.Intervals[1].OutputPrice, 1e-15)
	require.InDelta(t, 5e-6, *onModel.Pricing.Intervals[1].CacheWritePrice, 1e-15)
	require.InDelta(t, 0.5e-6, *onModel.Pricing.Intervals[1].CacheReadPrice, 1e-15)

	offModel := off.Models[0]
	require.Empty(t, offModel.LongContextBasis)
	require.Empty(t, offModel.Pricing.Intervals)
	require.InDelta(t, 2.5e-6, *offModel.Pricing.InputPrice, 1e-15)

	for _, m := range []PlazaModel{onModel, offModel} {
		require.NotNil(t, m.OfficialPricing)
		require.Len(t, m.OfficialPricing.Intervals, 2, "官方阶梯不受分组开关影响")
		require.InDelta(t, 5e-6, *m.OfficialPricing.Intervals[1].InputPrice, 1e-15)
		require.InDelta(t, 2.5e-6, *m.OfficialPricing.InputPrice, 1e-15)
	}
}

func TestListGroups_GeminiCatalogLadderShownWholeRequest(t *testing.T) {
	channels := []Channel{{
		ID: 1, Name: "ch", Status: StatusActive, GroupIDs: []int64{10},
		ModelMapping: map[string]map[string]string{PlatformGemini: {"gemini-2.5-pro": "gemini-2.5-pro"}},
	}}
	groups := []Group{{ID: 10, Name: "g", Platform: PlatformGemini, RateMultiplier: 1, LongContextPricingEnabled: true}}
	svc := newPlazaServiceWithBilling(channels, groups, map[int64]string{10: PlatformGemini},
		newStubPricingServiceFromJSON(t, geminiLadderCatalogJSON))
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out, 1)
	m := out[0].Models[0]
	require.Equal(t, ContextPricingBasisWholeRequest, m.LongContextBasis)
	require.Len(t, m.Pricing.Intervals, 2)
	require.Equal(t, "≤200K", m.Pricing.Intervals[0].TierLabel)
	require.Equal(t, ">200K", m.Pricing.Intervals[1].TierLabel)
	require.InDelta(t, 2.5e-6, *m.Pricing.Intervals[1].InputPrice, 1e-15)
	require.InDelta(t, 15e-6, *m.Pricing.Intervals[1].OutputPrice, 1e-15)
	// 官方参考价与实付同源：都来自目录数据的阶梯字段
	require.NotNil(t, m.OfficialPricing)
	require.Len(t, m.OfficialPricing.Intervals, 2)
}

func TestListGroups_GroupTokenCardOverridesChannelPricing(t *testing.T) {
	channels := []Channel{plazaPricedChannel(1, "ch", []int64{10}, PlatformAnthropic, "claude-sonnet-4")}
	groups := []Group{{
		ID: 10, Name: "g", Platform: PlatformAnthropic, RateMultiplier: 1, LongContextPricingEnabled: true,
		ModelPricing: []ChannelModelPricing{{Models: []string{"claude-sonnet-*"}, BillingMode: BillingModeToken, InputPrice: testPtrFloat64(1e-6)}},
	}}
	svc := newPlazaServiceWithBilling(channels, groups, map[int64]string{10: PlatformAnthropic}, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	m := out[0].Models[0]
	require.InDelta(t, 1e-6, *m.Pricing.InputPrice, 1e-15, "分组价卡优先于渠道平价")
	require.InDelta(t, 15e-6, *m.Pricing.OutputPrice, 1e-15, "卡未配置的项回落目录价")
	require.Empty(t, m.Pricing.Intervals)
}

func TestListGroups_ImageModelKeepsTierSynthesisWithBilling(t *testing.T) {
	channels := []Channel{{
		ID: 1, Name: "ch", Status: StatusActive, GroupIDs: []int64{10},
		ModelPricing: []ChannelModelPricing{{
			Platform: PlatformOpenAI, Models: []string{"gpt-image-2"}, BillingMode: BillingModeImage,
			PerRequestPrice: testPtrFloat64(0.04),
		}},
	}}
	groups := []Group{{
		ID: 10, Name: "g", Platform: PlatformOpenAI, RateMultiplier: 1, LongContextPricingEnabled: true,
		ImagePrice1K: testPtrFloat64(0.02),
	}}
	svc := newPlazaServiceWithBilling(channels, groups, map[int64]string{10: PlatformOpenAI}, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	m := out[0].Models[0]
	require.Equal(t, BillingModeImage, m.Pricing.BillingMode)
	require.Empty(t, m.LongContextBasis)
	require.Len(t, m.Pricing.Intervals, 3)
	require.InDelta(t, 0.02, *m.Pricing.Intervals[0].PerRequestPrice, 1e-12)
	require.InDelta(t, 0.04, *m.Pricing.Intervals[1].PerRequestPrice, 1e-12)
}

func TestListGroups_CatalogMissingStillShowsChannelFlatPricing(t *testing.T) {
	// 目录查不到的模型：计费按渠道平价（未配置项 $0），广场单档展示渠道平价，官方价为空。
	channels := []Channel{plazaPricedChannel(1, "ch", []int64{10}, PlatformAnthropic, "unknown-model-xyz")}
	groups := []Group{{ID: 10, Name: "g", Platform: PlatformAnthropic, RateMultiplier: 1, LongContextPricingEnabled: true}}
	svc := newPlazaServiceWithBilling(channels, groups, map[int64]string{10: PlatformAnthropic}, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	m := out[0].Models[0]
	require.NotNil(t, m.Pricing)
	require.InDelta(t, 3e-6, *m.Pricing.InputPrice, 1e-15)
	require.Empty(t, m.Pricing.Intervals)
	require.Nil(t, m.Pricing.CacheWritePrice, "目录无价且渠道未配置 → 无价")
	require.Nil(t, m.OfficialPricing)
}

func TestListGroups_TimePricingPassthrough(t *testing.T) {
	channels := []Channel{{
		ID: 1, Name: "ch", Status: StatusActive, GroupIDs: []int64{10},
		ModelPricing: []ChannelModelPricing{{
			Platform: PlatformDeepseek, Models: []string{"deepseek-chat"}, BillingMode: BillingModeToken,
			InputPrice: testPtrFloat64(0.28e-6), OutputPrice: testPtrFloat64(0.42e-6),
			TimePricing: &ChannelTimePricing{Timezone: "Asia/Shanghai", Periods: []ChannelTimePricingPeriod{
				{StartTime: "00:30", EndTime: "08:30", Multiplier: 0.5},
			}},
		}},
	}}
	groups := []Group{{ID: 10, Name: "cn", Platform: PlatformDeepseek, RateMultiplier: 1, LongContextPricingEnabled: true}}
	svc := newPlazaServiceWithBilling(channels, groups, map[int64]string{10: PlatformDeepseek}, nil)
	out, err := svc.ListGroups(context.Background())
	require.NoError(t, err)
	m := out[0].Models[0]
	require.NotNil(t, m.TimePricing)
	require.Equal(t, "Asia/Shanghai", m.TimePricing.Timezone)
	require.Len(t, m.TimePricing.Periods, 1)
	require.InDelta(t, 0.5, m.TimePricing.Periods[0].Multiplier, 1e-12)
	// 展示单价为标准时段价
	require.InDelta(t, 0.28e-6, *m.Pricing.InputPrice, 1e-15)
}

func TestPlazaReferencePrices(t *testing.T) {
	rt := ModelPlazaRuntime{Pricing: PlazaPricingSettings{Mode: "actual", AboveOfficial: "official", ExchangeRate: 7, Precision: "decimal"}, RechargeMultiplier: 5}
	unit, official := 20e-6, 10e-6
	m := PlazaModel{Name: "sample", Pricing: &ChannelModelPricing{BillingMode: BillingModeToken, InputPrice: &unit}, OfficialPricing: &PlazaOfficialPricing{InputPrice: &official}}
	g := PlazaGroup{ID: 1, RateMultiplier: 50, DisplayMultiplier: 0.21, Models: []PlazaModel{m}}
	get := func() []PlazaGroup { return rt.ReferenceGroups([]PlazaGroup{g}, map[int64]float64{1: 1.25}) }
	require.InDelta(t, 5e-6, *get()[0].Models[0].Pricing.InputPrice*7, 1e-14)
	require.Equal(t, 20e-6, unit)
	official = 0.5e-6
	require.Nil(t, get()[0].Models[0].Pricing)
	g.Models[0].DisplayMode = "actual"
	require.NotNil(t, get()[0].Models[0].Pricing)
	g.SubscriptionType = "subscription"
	require.Nil(t, get()[0].Models[0].Pricing)
	g.Models[0].DisplayMode = "hidden"
	require.Empty(t, get())
}

func TestPlazaTierComparisonAndRedaction(t *testing.T) {
	rt := ModelPlazaRuntime{Pricing: PlazaPricingSettings{Mode: "actual", AboveOfficial: "official", ExchangeRate: 7, Precision: "decimal"}, RechargeMultiplier: 5}
	limit := 100
	low, high := 35e-6, 70e-6
	m := PlazaModel{Pricing: &ChannelModelPricing{BillingMode: BillingModeToken, Intervals: []PricingInterval{
		{MaxTokens: &limit, CacheWrite12hPrice: &low}, {MinTokens: limit, CacheWrite12hPrice: &high},
	}}, LongContextBasis: ContextPricingBasisWholeRequest, OfficialPricing: &PlazaOfficialPricing{Intervals: []PricingInterval{
		{MaxTokens: &limit, CacheWrite12hPrice: testPtrFloat64(1e-6)}, {MinTokens: limit, CacheWrite12hPrice: testPtrFloat64(2e-6)},
	}}}
	g := PlazaGroup{RateMultiplier: 1, Models: []PlazaModel{m}}
	get := func() PlazaModel { return rt.ReferenceGroups([]PlazaGroup{g}, nil)[0].Models[0] }
	require.NotNil(t, get().Pricing, "equal prices and different non-overlapping tiers must not trigger hiding")
	high += 1e-12
	require.Nil(t, get().Pricing, "do not compare rounded values")
	high = 70e-6
	g.Models[0].TimePricing = &TimePricingSchedule{Periods: []TimePricingPeriod{{Multiplier: 1.5}}}
	masked := get()
	require.Nil(t, masked.Pricing)
	require.Nil(t, masked.TimePricing)
	require.Empty(t, masked.LongContextBasis)
	rt.Pricing.AboveOfficial = "show"
	require.NotNil(t, get().Pricing)
	rt.Pricing.AboveOfficial = "official"
	g.Models[0].TimePricing = nil
	g.PeakRateEnabled = true
	g.PeakRateMultiplier = 1.1
	g.PeakStart, g.PeakEnd = "09:00", "17:00"
	require.NotNil(t, get().Pricing, "legacy peak fields do not affect a balance group")
	require.False(t, rt.ReferenceGroups([]PlazaGroup{g}, nil)[0].PeakRateEnabled)
	g.SubscriptionType = SubscriptionTypeSubscription
	sub := rt.ReferenceGroups([]PlazaGroup{g}, nil)[0]
	require.Nil(t, sub.Models[0].Pricing)
	require.False(t, sub.PeakRateEnabled)
	g.SubscriptionType = SubscriptionTypeStandard
	g.PeakRateEnabled = false
	m.Pricing.ReasoningEffortMultipliers = map[string]float64{"high": 2}
	require.Nil(t, get().Pricing)
	g.Models[0].OfficialPricing = nil
	rt.Pricing.Mode = "official"
	require.Nil(t, get().Pricing)
	g.Models[0].DisplayMode = "actual"
	require.NotNil(t, get().Pricing)
	rt.Pricing.ExchangeRate = 0
	require.Nil(t, get().Pricing)
}

func TestPlazaIndependentMediaRates(t *testing.T) {
	rt := ModelPlazaRuntime{Pricing: PlazaPricingSettings{Mode: "actual", ExchangeRate: 7, AboveOfficial: "official"}, RechargeMultiplier: 5}
	g := PlazaGroup{ID: 1, RateMultiplier: 3, ImageRateIndependent: true, ImageRateMultiplier: 2, VideoRateIndependent: true, VideoRateMultiplier: 0.5}
	for _, mode := range []BillingMode{BillingModeImage, BillingModeVideo, BillingModePerRequest} {
		g.Models = append(g.Models, PlazaModel{Pricing: &ChannelModelPricing{BillingMode: mode, PerRequestPrice: testPtrFloat64(35), Intervals: []PricingInterval{{PerRequestPrice: testPtrFloat64(70)}}}, OfficialPricing: &PlazaOfficialPricing{InputPrice: testPtrFloat64(1e-6)}})
	}
	out := rt.ReferenceGroups([]PlazaGroup{g}, map[int64]float64{1: 1.25})
	for i, want := range []float64{2, 0.5, 1.25} {
		p := out[0].Models[i].Pricing
		require.InDelta(t, want, *p.PerRequestPrice, 1e-12)
		require.InDelta(t, 2*want, *p.Intervals[0].PerRequestPrice, 1e-12)
		require.Equal(t, 70.0, *g.Models[i].Pricing.Intervals[0].PerRequestPrice)
	}
}

func TestPlazaChannelOverrideValidationAndAlias(t *testing.T) {
	svc := ChannelService{}
	ch := plazaPricedChannel(1, "C", []int64{10}, "openai", "Alpha", "Beta")
	ch.ModelMapping = map[string]map[string]string{"openai": {"alias": "ALPHA"}}
	save := func(features map[string]any) error {
		return svc.applyUpdateInput(t.Context(), &ch, &UpdateChannelInput{FeaturesConfig: features})
	}
	require.Error(t, save(map[string]any{plazaModesKey: map[string]any{"openai": map[string]any{"alpha": "custom"}}}))
	require.NoError(t, save(map[string]any{plazaModesKey: map[string]any{"openai": map[string]any{"alpha": "hidden", "beta": "official"}}}))
	require.NoError(t, save(map[string]any{"expose_response_model": true}))
	groups, err := newPlazaService([]Channel{ch}, []Group{{ID: 10, Platform: "openai", RateMultiplier: 1}}, nil).ListGroups(t.Context())
	require.NoError(t, err)
	rt := ModelPlazaRuntime{Pricing: PlazaPricingSettings{Mode: "actual", ExchangeRate: 7}, RechargeMultiplier: 5}
	models := rt.ReferenceGroups(groups, nil)[0].Models
	require.Len(t, models, 1)
	require.Equal(t, "Beta", models[0].Name)
	require.Nil(t, models[0].Pricing)
	require.NoError(t, save(map[string]any{plazaModesKey: map[string]any{}}))
	require.Empty(t, ch.plazaModeLookup()("openai", "Alpha"))
}

func TestPlazaWildcardPriceProtectsMappedModels(t *testing.T) {
	ch := Channel{ModelMapping: map[string]map[string]string{"openai": {"alias": "private-A"}}, FeaturesConfig: map[string]any{plazaModesKey: map[string]any{"openai": map[string]any{"private-*": "hidden"}}}}
	mode := ch.plazaModeLookup()
	require.Equal(t, "hidden", mode("openai", "alias"))
	require.Equal(t, "hidden", mode("openai", "Private-B"))
	require.Empty(t, mode("anthropic", "Private-B"))
}

func TestPlazaModeFollowsPricingLookup(t *testing.T) {
	ch := plazaPricedChannel(1, "C", []int64{10}, "openai", "gpt-6-astra", "foo", "foo:literal", "public-a")
	ch.FeaturesConfig = map[string]any{plazaModesKey: map[string]any{
		"openai":    map[string]any{"gpt-6-astra": "hidden", "foo": "official"},
		"anthropic": map[string]any{"claude-sonnet-4.5": "hidden"},
	}}
	ch.ModelMapping = map[string]map[string]string{"openai": {"public-*": "gpt-6-astra"}}
	mode := ch.plazaModeLookup()
	require.Equal(t, "hidden", mode("anthropic", "claude-sonnet-4-5"))
	require.Equal(t, "hidden", mode("openai", "gpt-6"))
	require.Equal(t, "hidden", mode("openai", "Public-A"))
	require.Equal(t, "official", mode("openai", "foo:tag"))
	require.Empty(t, mode("openai", "foo:literal"))
}

func TestPlazaCatalogMedia(t *testing.T) {
	ch := plazaPricedChannel(1, "ch", []int64{10}, "openai", "grok-imagine-video")
	ch.ModelPricing[0].BillingMode = BillingModeVideo
	ch.ModelPricing[0].PerRequestPrice = testPtrFloat64(0.4)
	ch.ModelPricing = append(ch.ModelPricing, ChannelModelPricing{Platform: "openai", Models: []string{"art"}, BillingMode: BillingModeImage, PerRequestPrice: testPtrFloat64(0.5)})
	g := Group{ID: 10, Platform: "openai", RateMultiplier: 1, VideoPrice480P: testPtrFloat64(0.2)}
	groups, err := newPlazaService([]Channel{ch}, []Group{g}, nil).ListGroups(context.Background())
	require.NoError(t, err)
	v := groups[0].Models[1]
	require.Equal(t, "second", v.BillingUnit)
	require.Len(t, v.Pricing.Intervals, 2)
	require.Equal(t, 0.2, *v.Pricing.Intervals[0].PerRequestPrice)
	require.Equal(t, 0.4, *v.Pricing.Intervals[1].PerRequestPrice)
	require.Len(t, v.OfficialPricing.Intervals, 2)
	rt := ModelPlazaRuntime{Pricing: PlazaPricingSettings{Mode: "actual", ExchangeRate: 1, AboveOfficial: "official"}, RechargeMultiplier: 1}
	visible := rt.ReferenceGroups(groups, nil)[0].Models
	require.Nil(t, visible[1].Pricing)
	require.Equal(t, "video", visible[1].ModelType)
	rt.Pricing.Mode = "official"
	image := rt.ReferenceGroups(groups, nil)[0].Models[0]
	require.Equal(t, "image", image.ModelType)
	require.Equal(t, "image", image.BillingUnit)
	require.Nil(t, image.Pricing)
	require.Nil(t, image.OfficialPricing)
}

func TestPlazaCatalogBillingUnits(t *testing.T) {
	g := &Group{VideoPrice480P: testPtrFloat64(8), VideoModelPrices: map[string]map[string]float64{"muse-video": {"720p": 0.6}}}
	svc := &ModelPlazaService{}
	muse := PlazaModel{Name: "muse-video", Pricing: &ChannelModelPricing{BillingMode: BillingModeVideo, PerRequestPrice: testPtrFloat64(5)}}
	svc.fillDisplayPricing(context.Background(), &muse, g)
	require.Nil(t, muse.OfficialPricing)
	require.Len(t, muse.Pricing.Intervals, 1)
	require.Equal(t, 0.6, *muse.Pricing.Intervals[0].PerRequestPrice)
	for _, tc := range []struct {
		name       string
		mode       BillingMode
		kind, unit string
	}{
		{"grok-imagine-video", BillingModePerRequest, "video", "request"},
		{"Midjourney V7", BillingModePerRequest, "image", "request"},
		{"gpt-image-2", BillingModeToken, "image", "token"},
		{"custom-video", BillingModeVideo, "video", "second"},
		{"custom", BillingModePerRequest, "text", "request"},
	} {
		m := PlazaModel{Name: tc.name, Pricing: &ChannelModelPricing{BillingMode: tc.mode, PerRequestPrice: testPtrFloat64(0.9)}}
		svc.fillDisplayPricing(context.Background(), &m, &Group{})
		require.Equal(t, tc.kind, m.ModelType, tc.name)
		require.Equal(t, tc.unit, m.BillingUnit, tc.name)
		require.Nil(t, m.OfficialPricing)
	}
}

func TestPlazaMixedVideoUnits(t *testing.T) {
	ch := plazaPricedChannel(1, "ch", []int64{1}, "openai", "grok-imagine-video")
	ch.ModelPricing[0].BillingMode = BillingModePerRequest
	ch.ModelPricing[0].PerRequestPrice = testPtrFloat64(50)
	g := Group{ID: 1, Platform: "openai", VideoRateIndependent: true, VideoRateMultiplier: 0.5, RateMultiplier: 1, VideoPrice480P: testPtrFloat64(0.01)}
	groups, err := newPlazaService([]Channel{ch}, []Group{g}, nil).ListGroups(context.Background())
	require.NoError(t, err)
	rt := ModelPlazaRuntime{Pricing: PlazaPricingSettings{Mode: "actual", ExchangeRate: 1, AboveOfficial: "official"}, RechargeMultiplier: 1}
	m := rt.ReferenceGroups(groups, nil)[0].Models[0]
	require.Equal(t, "second", m.BillingUnit)
	require.Equal(t, []string{"720p"}, m.RequestTiers)
	require.Len(t, m.Pricing.Intervals, 2)
	require.Equal(t, 25.0, *m.Pricing.Intervals[1].PerRequestPrice)
	rt.Pricing.Mode = "official"
	restricted := rt.ReferenceGroups(groups, nil)[0].Models[0]
	require.Empty(t, restricted.RequestTiers)
	require.Nil(t, restricted.Pricing)
	require.Len(t, restricted.OfficialPricing.Intervals, 2)
}
