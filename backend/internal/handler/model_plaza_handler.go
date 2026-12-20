package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"

	"github.com/gin-gonic/gin"
)

// ModelPlazaHandler 处理「模型广场」查询。
//
// 广场路由挂 OptionalJWT 中间件：匿名可访问（除非 require_auth 开启），带 token 则
// 识别用户。可见性规则（橱窗语义，与「可用渠道」的可绑定语义不同）：
//   - 匿名：仅非专属分组（订阅型照常展示）；
//   - 登录：非专属分组 + user_allowed_groups 授权或持有有效订阅的专属分组；
//     若该用户开启了公开分组限制，则公开分组同样需要落在授权集合内。
type ModelPlazaHandler struct {
	plazaService   *service.ModelPlazaService
	apiKeyService  *service.APIKeyService
	settingService *service.SettingService
}

// NewModelPlazaHandler 创建模型广场 handler。
func NewModelPlazaHandler(
	plazaService *service.ModelPlazaService,
	apiKeyService *service.APIKeyService,
	settingService *service.SettingService,
) *ModelPlazaHandler {
	return &ModelPlazaHandler{
		plazaService:   plazaService,
		apiKeyService:  apiKeyService,
		settingService: settingService,
	}
}

// modelPlazaModel 广场模型条目只包含目录信息。
// 价格字段不属于广场公开接口，避免泄露官方价、系统参考价或渠道模型价。
type modelPlazaModel struct {
	ModelType   string `json:"model_type"`
	BillingUnit string `json:"billing_unit"`
	Name        string `json:"name"`
	Platform    string `json:"platform"`
}

// modelPlazaGroup 广场分组条目（白名单字段）。
type modelPlazaGroup struct {
	ID                int64             `json:"id"`
	Name              string            `json:"name"`
	Platform          string            `json:"platform"`
	DisplayMultiplier float64           `json:"display_multiplier"`
	RateMultiplier    float64           `json:"rate_multiplier"`
	IsExclusive       bool              `json:"is_exclusive"`
	Models            []modelPlazaModel `json:"models"`
}

// modelPlazaResponse 广场页响应。
type modelPlazaResponse struct {
	Groups []modelPlazaGroup `json:"groups"`
}

// Get 返回模型广场数据。
// GET /api/v1/model-plaza
func (h *ModelPlazaHandler) Get(c *gin.Context) {
	if h.settingService == nil {
		response.NotFound(c, "Model plaza is not enabled")
		return
	}
	rt := h.settingService.GetModelPlazaRuntime(c.Request.Context())
	if !rt.Enabled {
		response.NotFound(c, "Model plaza is not enabled")
		return
	}

	subject, authed := middleware.GetAuthSubjectFromContext(c)
	if rt.RequireAuth && !authed {
		response.Unauthorized(c, "Authentication required")
		return
	}

	groups, err := h.plazaService.ListGroups(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}

	// allowedGroups == nil 表示匿名；登录用户恒为非 nil（可能为空集合）。
	var allowedGroups map[int64]struct{}
	var restrictPublicGroups bool
	if authed {
		allowedGroups, restrictPublicGroups, err = h.apiKeyService.GetUserGroupVisibility(c.Request.Context(), subject.UserID)
		if err != nil {
			// 可见性数据拿不到时不能静默降级成匿名视图（会错漏专属分组），直接报错。
			response.ErrorFrom(c, err)
			return
		}
	}

	visible := filterPlazaVisibleGroups(groups, allowedGroups, restrictPublicGroups)

	// 广场可匿名访问，分组文案随请求语言变化，提示中间缓存按语言区分。
	// 追加而非覆盖：CORS 中间件已为具体来源写入 Vary: Origin。
	c.Writer.Header().Add("Vary", "Accept-Language")
	c.Header("Cache-Control", "private, no-store")
	out := toLocalizedModelPlazaGroups(filterPlazaCatalogGroups(visible), c.GetHeader("Accept-Language"))
	response.Success(c, modelPlazaResponse{
		Groups: out,
	})
}

// filterPlazaCatalogGroups removes model-level hidden entries while preserving the
// group and model directory. It deliberately does not resolve or transform pricing.
func filterPlazaCatalogGroups(groups []service.PlazaGroup) []service.PlazaGroup {
	out := make([]service.PlazaGroup, 0, len(groups))
	for _, group := range groups {
		models := make([]service.PlazaModel, 0, len(group.Models))
		for _, model := range group.Models {
			if model.DisplayMode == "hidden" {
				continue
			}
			models = append(models, model)
		}
		if len(models) == 0 {
			continue
		}
		group.Models = models
		out = append(out, group)
	}
	return out
}

// filterPlazaVisibleGroups 按登录态裁剪分组可见性。
// allowedGroups == nil 表示匿名（仅非专属）；非 nil 包含普通授权及有效订阅分组。
// restrictPublicGroups 为 true 时，公开分组也必须落在 allowedGroups 内，否则用户会
// 在广场看到自己实际绑定不了的分组。
func filterPlazaVisibleGroups(
	groups []service.PlazaGroup,
	allowedGroups map[int64]struct{},
	restrictPublicGroups bool,
) []service.PlazaGroup {
	visible := make([]service.PlazaGroup, 0, len(groups))
	for _, g := range groups {
		if g.SubscriptionType == service.SubscriptionTypeSubscription {
			continue
		}
		if g.IsExclusive || (restrictPublicGroups && allowedGroups != nil) {
			if allowedGroups == nil {
				continue
			}
			if _, ok := allowedGroups[g.ID]; !ok {
				continue
			}
		}
		visible = append(visible, g)
	}
	return visible
}

// toLocalizedModelPlazaGroups 转换可见分组目录。
func toLocalizedModelPlazaGroups(visible []service.PlazaGroup, acceptLanguage string) []modelPlazaGroup {
	out := make([]modelPlazaGroup, 0, len(visible))
	for i := range visible {
		group := toModelPlazaGroupDTO(&visible[i])
		localizedName, _ := visible[i].I18n.Localize(acceptLanguage, group.Name, "")
		group.Name = localizedName
		out = append(out, group)
	}
	return out
}

// toModelPlazaGroupDTO 返回目录字段以及倍率筛选所需的费率字段，不包含任何价格。
func toModelPlazaGroupDTO(g *service.PlazaGroup) modelPlazaGroup {
	models := make([]modelPlazaModel, 0, len(g.Models))
	for i := range g.Models {
		m := &g.Models[i]
		models = append(models, modelPlazaModel{
			Name:        m.Name,
			ModelType:   m.ModelType,
			BillingUnit: m.BillingUnit,
			Platform:    m.Platform,
		})
	}
	return modelPlazaGroup{
		ID:                g.ID,
		Name:              g.Name,
		Platform:          g.Platform,
		DisplayMultiplier: g.DisplayMultiplier,
		RateMultiplier:    g.RateMultiplier,
		IsExclusive:       g.IsExclusive,
		Models:            models,
	}
}
