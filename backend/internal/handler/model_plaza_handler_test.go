//go:build unit

package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func plazaGroups() []service.PlazaGroup {
	return []service.PlazaGroup{
		{ID: 1, Name: "public-standard", Platform: "anthropic", SubscriptionType: "standard", RateMultiplier: 1},
		{ID: 2, Name: "exclusive-a", Platform: "anthropic", IsExclusive: true, RateMultiplier: 0.5},
		{ID: 3, Name: "public-subscription", Platform: "openai", SubscriptionType: "subscription", RateMultiplier: 1},
		{ID: 4, Name: "exclusive-b", Platform: "openai", IsExclusive: true, RateMultiplier: 0.8},
	}
}

func TestFilterPlazaVisibleGroups_AnonymousSeesOnlyNonExclusive(t *testing.T) {
	// 订阅型分组不在模型广场展示。
	visible := filterPlazaVisibleGroups(plazaGroups(), nil, false)
	require.Len(t, visible, 1)
	require.Equal(t, int64(1), visible[0].ID)
}

func TestFilterPlazaVisibleGroups_AuthedSeesGrantedExclusive(t *testing.T) {
	// 登录:非专属 + 授权的专属;未授权的专属仍不可见。
	allowed := map[int64]struct{}{2: {}}
	visible := filterPlazaVisibleGroups(plazaGroups(), allowed, false)
	require.Len(t, visible, 2)
	ids := make([]int64, 0, len(visible))
	for _, g := range visible {
		ids = append(ids, g.ID)
	}
	require.ElementsMatch(t, []int64{1, 2}, ids)
}

func TestFilterPlazaVisibleGroups_AuthedEmptySetSeesNoExclusive(t *testing.T) {
	// 登录但无任何专属授权(空集合,非 nil):与匿名同样只见非专属,
	// 但语义区分要保持——空集合不能被当作 nil 匿名分支。
	visible := filterPlazaVisibleGroups(plazaGroups(), map[int64]struct{}{}, false)
	require.Len(t, visible, 1)
}

func TestFilterPlazaVisibleGroups_RestrictedUserSeesOnlyGrantedPublic(t *testing.T) {
	// 开启公开分组限制后，公开分组也必须落在授权集合内，否则用户会在广场
	// 看到自己实际绑定不了的分组。
	allowed := map[int64]struct{}{1: {}, 2: {}}
	visible := filterPlazaVisibleGroups(plazaGroups(), allowed, true)
	ids := make([]int64, 0, len(visible))
	for _, g := range visible {
		ids = append(ids, g.ID)
	}
	// 3 是未授权的公开分组，受限后不可见；4 是未授权的专属分组，一贯不可见。
	require.ElementsMatch(t, []int64{1, 2}, ids)
}

func TestFilterPlazaVisibleGroups_RestrictionDoesNotAffectAnonymous(t *testing.T) {
	// 匿名没有用户记录，限制标志无从谈起，可见性必须与未受限时一致。
	visible := filterPlazaVisibleGroups(plazaGroups(), nil, true)
	ids := make([]int64, 0, len(visible))
	for _, g := range visible {
		ids = append(ids, g.ID)
	}
	require.ElementsMatch(t, []int64{1}, ids)
}

func TestModelPlazaHandler_NilSettingServiceFailsClosed404(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h := &ModelPlazaHandler{} // settingService == nil → fail-closed
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/model-plaza", nil)

	h.Get(c)

	require.Equal(t, http.StatusNotFound, w.Code)
}

func TestToModelPlazaGroupDTO_UsesOfficialAndSystemReferencePricing(t *testing.T) {
	g := service.PlazaGroup{
		ID: 2, Name: "vip", Description: "d", Platform: "anthropic",
		SubscriptionType: "standard", RateMultiplier: 1.25, DisplayMultiplier: 0.2, IsExclusive: true,
		Models: []service.PlazaModel{{
			Name: "claude-sonnet", ModelType: "text", BillingUnit: "token", Platform: "anthropic",
			Pricing:         &service.ChannelModelPricing{BillingMode: service.BillingModeToken, InputPrice: testPtr(123.45)},
			OfficialPricing: &service.PlazaOfficialPricing{InputPrice: testPtr(0.003)},
		}},
	}
	rt := service.ModelPlazaRuntime{RechargeMultiplier: 5, Pricing: service.PlazaPricingSettings{ExchangeRate: 6.8, Precision: "decimal"}}
	raw, err := json.Marshal(toModelPlazaGroupDTO(&g, rt, nil))
	require.NoError(t, err)
	var decoded map[string]any
	require.NoError(t, json.Unmarshal(raw, &decoded))
	require.Equal(t, 0.2, decoded["display_multiplier"])
	require.Equal(t, 1.25, decoded["rate_multiplier"])
	model := decoded["models"].([]any)[0].(map[string]any)
	require.Equal(t, 0.003, model["official_pricing"].(map[string]any)["input_price"])
	// System reference is official price × display multiplier ÷ recharge ratio ÷ FX.
	require.InDelta(t, 0.003*0.2/5/6.8, model["pricing"].(map[string]any)["input_price"], 1e-12)
	// The channel override must never appear in the public model-plaza DTO.
	require.NotEqual(t, 123.45, model["pricing"].(map[string]any)["input_price"])
}

func TestToModelPlazaGroupDTO_ReferencePricingFallsBackToEffectiveRateWhenDisplayUnset(t *testing.T) {
	g := service.PlazaGroup{
		ID: 7, Platform: "openai", RateMultiplier: 3,
		Models: []service.PlazaModel{{
			Name: "gpt-test", ModelType: "text", BillingUnit: "token", Platform: "openai",
			OfficialPricing: &service.PlazaOfficialPricing{InputPrice: testPtr(0.003)},
		}},
	}
	rt := service.ModelPlazaRuntime{RechargeMultiplier: 5, Pricing: service.PlazaPricingSettings{ExchangeRate: 1}}
	userRate := map[int64]float64{7: 2}
	got := toModelPlazaGroupDTO(&g, rt, userRate)
	require.InDelta(t, 0.003*2/5, *got.Models[0].Pricing.InputPrice, 1e-12)
}

func TestToModelPlazaGroupDTO_DisplayRateOverridesUserAndIndependentMediaRates(t *testing.T) {
	g := service.PlazaGroup{
		ID: 8, RateMultiplier: 3, DisplayMultiplier: 0.25,
		ImageRateIndependent: true, ImageRateMultiplier: 4,
		VideoRateIndependent: true, VideoRateMultiplier: 5,
		Models: []service.PlazaModel{
			{Name: "image", ModelType: "image", BillingUnit: "image", OfficialPricing: &service.PlazaOfficialPricing{InputPrice: testPtr(0.1)}},
			{Name: "video", ModelType: "video", BillingUnit: "second", OfficialPricing: &service.PlazaOfficialPricing{Intervals: []service.PricingInterval{{TierLabel: "720p", PerRequestPrice: testPtr(0.2)}}}},
		},
	}
	rt := service.ModelPlazaRuntime{RechargeMultiplier: 1, Pricing: service.PlazaPricingSettings{ExchangeRate: 1}}
	got := toModelPlazaGroupDTO(&g, rt, map[int64]float64{8: 2})
	require.InDelta(t, 0.1*0.25, *got.Models[0].Pricing.InputPrice, 1e-12)
	require.InDelta(t, 0.2*0.25, *got.Models[1].Pricing.Intervals[0].PerRequestPrice, 1e-12)
}

func TestModelPlazaReferenceUnitsAndMissingPrices(t *testing.T) {
	rt := service.ModelPlazaRuntime{RechargeMultiplier: 5, Pricing: service.PlazaPricingSettings{ExchangeRate: 6.8}}
	catalog := &service.PlazaOfficialPricing{Intervals: []service.PricingInterval{
		{TierLabel: "480p", PerRequestPrice: testPtr(0.34)},
		{TierLabel: "720p", PerRequestPrice: testPtr(0.68)},
	}}
	groups := []service.PlazaGroup{{ID: 7, RateMultiplier: 3, VideoRateIndependent: true, VideoRateMultiplier: 0.5,
		Models: []service.PlazaModel{
			{ModelType: "video", BillingUnit: "second", OfficialPricing: catalog, RequestTiers: []string{"720p"}},
			{ModelType: "text", BillingUnit: "token", OfficialPricing: &service.PlazaOfficialPricing{InputPrice: testPtr(0.34)}},
			{ModelType: "image", BillingUnit: "image", Pricing: &service.ChannelModelPricing{PerRequestPrice: testPtr(123)}, RequestTiers: []string{"1K"}},
		},
	}}
	models := toLocalizedModelPlazaGroups(groups, "zh", rt, map[int64]float64{7: 2})[0].Models
	require.InDelta(t, 0.005, *models[0].Pricing.Intervals[0].PerRequestPrice, 1e-12)
	// A per-second official price is not a per-request quote for the same resolution.
	require.Nil(t, models[0].Pricing.Intervals[1].PerRequestPrice)
	require.Equal(t, 0.68, *catalog.Intervals[1].PerRequestPrice)
	require.InDelta(t, 0.02, *models[1].Pricing.InputPrice, 1e-12)
	require.Nil(t, models[2].Pricing)
	require.Empty(t, models[2].RequestTiers)
	rt.Pricing.ExchangeRate = 0
	withoutFX := toLocalizedModelPlazaGroups(groups, "zh", rt, nil)[0].Models[0]
	require.Nil(t, withoutFX.Pricing)
	require.Empty(t, withoutFX.RequestTiers)
	require.NotNil(t, withoutFX.OfficialPricing)
}

func TestFilterPlazaCatalogGroups_RemovesHiddenModelsWithoutPricingResolution(t *testing.T) {
	groups := []service.PlazaGroup{{ID: 1, Name: "catalog", Models: []service.PlazaModel{
		{Name: "hidden", DisplayMode: "hidden", Pricing: &service.ChannelModelPricing{InputPrice: testPtr(999)}},
		{Name: "visible", DisplayMode: "official", Pricing: &service.ChannelModelPricing{InputPrice: testPtr(888)}},
	}}}
	visible := filterPlazaCatalogGroups(groups)
	require.Len(t, visible, 1)
	require.Len(t, visible[0].Models, 1)
	require.Equal(t, "visible", visible[0].Models[0].Name)
}

func testPtr(v float64) *float64 { return &v }

func TestFilterPlazaVisibleGroups_SubscribedExclusiveGroup(t *testing.T) {
	groups := []service.PlazaGroup{
		{ID: 42, IsExclusive: true, SubscriptionType: "subscription"},
		{ID: 43, IsExclusive: true, SubscriptionType: "subscription"},
		{ID: 44, IsExclusive: true, SubscriptionType: "standard"},
	}
	require.Empty(t, filterPlazaVisibleGroups(groups, nil, false))
	visible := filterPlazaVisibleGroups(groups, map[int64]struct{}{42: {}, 44: {}}, false)
	require.Len(t, visible, 1)
	require.Equal(t, int64(44), visible[0].ID)
}

type plazaVarySettingRepo struct{ service.SettingRepository }

func (plazaVarySettingRepo) GetMultiple(context.Context, []string) (map[string]string, error) {
	return map[string]string{service.SettingKeyModelPlazaEnabled: "true"}, nil
}

type plazaVaryChannelRepo struct{ service.ChannelRepository }

func (plazaVaryChannelRepo) ListAll(context.Context) ([]service.Channel, error) { return nil, nil }

type plazaVaryGroupRepo struct{ service.GroupRepository }

func (plazaVaryGroupRepo) ListActive(context.Context) ([]service.Group, error) { return nil, nil }

func TestModelPlazaHandler_VaryKeepsCORSOrigin(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h := NewModelPlazaHandler(
		service.NewModelPlazaService(plazaVaryChannelRepo{}, plazaVaryGroupRepo{}, nil, nil, nil),
		nil,
		service.NewSettingService(plazaVarySettingRepo{}, &config.Config{}),
	)
	r := gin.New()
	r.Use(middleware.CORS(config.CORSConfig{AllowedOrigins: []string{"https://a.example", "https://b.example"}}))
	r.GET("/api/v1/model-plaza", h.Get)

	for _, origin := range []string{"https://a.example", "https://b.example"} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/model-plaza", nil)
		req.Header.Set("Origin", origin)
		req.Header.Set("Accept-Language", "en")
		w := httptest.NewRecorder()

		r.ServeHTTP(w, req)

		require.Equal(t, http.StatusOK, w.Code, w.Body.String())
		require.Equal(t, origin, w.Header().Get("Access-Control-Allow-Origin"))
		// 共享缓存需同时按来源与语言区分，否则 A 来源的响应可能被复用给 B。
		require.Equal(t, []string{"Origin", "Accept-Language"}, w.Header().Values("Vary"))
	}
}

type plazaBananaChannels struct{ service.ChannelRepository }
type plazaBananaGroups struct{ service.GroupRepository }

func (plazaBananaChannels) ListAll(context.Context) ([]service.Channel, error) {
	return []service.Channel{{ID: 1, Status: service.StatusActive, GroupIDs: []int64{10}, ModelPricing: []service.ChannelModelPricing{{
		Platform: service.PlatformGemini, Models: []string{"gemini-nano-banana-3"}, BillingMode: service.BillingModeImage, PerRequestPrice: testPtr(123),
	}}}}, nil
}
func (plazaBananaGroups) ListActive(context.Context) ([]service.Group, error) {
	return []service.Group{{ID: 10, Platform: service.PlatformGemini, RateMultiplier: 1, ImagePrice8K: testPtr(456)}}, nil
}

func TestModelPlazaNanoBanana8KPublicPrice(t *testing.T) {
	plaza := service.NewModelPlazaService(plazaBananaChannels{}, plazaBananaGroups{}, nil, nil, nil)
	h := NewModelPlazaHandler(plaza, nil, service.NewSettingService(plazaVarySettingRepo{}, &config.Config{}))
	r := gin.New()
	r.GET("/api/v1/model-plaza", h.Get)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/model-plaza", nil))
	require.Equal(t, http.StatusOK, w.Code)
	var response struct {
		Data modelPlazaResponse `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &response))
	require.Len(t, response.Data.Groups, 1)
	require.Len(t, response.Data.Groups[0].Models, 1)
	model := response.Data.Groups[0].Models[0]
	require.Nil(t, model.Pricing, "no local conversion without an exchange rate")
	require.NotNil(t, model.OfficialPricing)
	require.Len(t, model.OfficialPricing.Intervals, 4)
	tier := model.OfficialPricing.Intervals[3]
	require.Equal(t, "8K", tier.TierLabel)
	require.InDelta(t, 0.3402, *tier.PerRequestPrice, 1e-9, "do not expose channel or group prices")
}
