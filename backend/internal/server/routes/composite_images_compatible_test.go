//go:build unit

package routes

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/handler"
	servermiddleware "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type compatibleImagesAccounts struct {
	service.AccountRepository
	accounts []service.Account
}

func (r compatibleImagesAccounts) GetByID(_ context.Context, id int64) (*service.Account, error) {
	for _, account := range r.accounts {
		if account.ID == id {
			return &account, nil
		}
	}
	return nil, service.ErrNoAvailableAccounts
}

func (r compatibleImagesAccounts) ListSchedulableByPlatform(context.Context, string) ([]service.Account, error) {
	return r.accounts, nil
}

func (r compatibleImagesAccounts) ListSchedulableUngroupedByPlatform(context.Context, string) ([]service.Account, error) {
	return r.accounts, nil
}

func (r compatibleImagesAccounts) ListSchedulableByGroupIDAndPlatform(context.Context, int64, string) ([]service.Account, error) {
	return r.accounts, nil
}

func (r compatibleImagesAccounts) ListModelAvailabilityCandidates(context.Context, *int64, []string, bool) ([]service.Account, error) {
	return r.accounts, nil
}

type compatibleImagesUpstream struct {
	service.HTTPUpstream
	accountIDs []int64
	body       []byte
}

func (u *compatibleImagesUpstream) Do(req *http.Request, _ string, id int64, _ int) (*http.Response, error) {
	u.accountIDs = append(u.accountIDs, id)
	var err error
	u.body, err = io.ReadAll(req.Body)
	if err != nil {
		return nil, err
	}
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}, "X-Request-Id": {"compatible-image-test"}}, Body: io.NopCloser(strings.NewReader(`{"data":[{"b64_json":"aW1hZ2U="}]}`))}, nil
}

type compatibleImagesUsage struct {
	service.UsageLogRepository
	logs []*service.UsageLog
}

func (r *compatibleImagesUsage) Create(_ context.Context, log *service.UsageLog) (bool, error) {
	r.logs = append(r.logs, log)
	return true, nil
}

func TestCompositeCompatibleImagesEndToEnd(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, scenario := range []string{"generation", "json_edit", "multipart_alias", "disabled", "native_only", "restricted"} {
		t.Run(scenario, func(t *testing.T) {
			const model = "gemini-3.1-flash-image"
			groupID := int64(101)
			price := 0.17
			group := &service.Group{ID: groupID, Platform: service.PlatformComposite, AllowImageGeneration: scenario != "disabled", RateMultiplier: 1, ImagePrice1K: &price, ImagePrice2K: &price, ImagePrice4K: &price}
			accounts := []service.Account{}
			// Native accounts deliberately advertise the same model and have higher
			// priority, proving the image capability fence controls selection.
			for i, typ := range []string{service.AccountTypeOAuth, service.AccountTypeSetupToken, service.AccountTypeAPIKey} {
				if scenario == "native_only" && typ == service.AccountTypeAPIKey {
					continue
				}
				mapping := map[string]any{model: model}
				if scenario == "restricted" && typ == service.AccountTypeAPIKey {
					mapping = map[string]any{"gpt-image-2": "gpt-image-2"}
				}
				accounts = append(accounts, service.Account{ID: int64(i + 1), Platform: service.PlatformOpenAI, Type: typ, Status: service.StatusActive, Schedulable: true, Priority: i, Credentials: map[string]any{"api_key": "fixture-key", "access_token": "unused-native-token", "base_url": "https://compatible.example/v1", "model_mapping": mapping}})
			}
			cfg := &config.Config{RunMode: config.RunModeSimple}
			repo := compatibleImagesAccounts{accounts: accounts}
			upstream, usage := &compatibleImagesUpstream{}, &compatibleImagesUsage{}
			billingCache := service.NewBillingCacheService(nil, nil, nil, nil, nil, nil, cfg, nil)
			t.Cleanup(billingCache.Stop)
			gateway := service.NewOpenAIGatewayService(repo, usage, nil, nil, nil, nil, nil, cfg, nil, nil, service.NewBillingService(cfg, nil), nil, billingCache, upstream, &service.DeferredService{}, nil, nil, nil, nil, nil, nil, nil)
			imagesHandler := handler.NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billingCache, service.NewAPIKeyService(nil, nil, nil, nil, nil, nil, cfg), nil, nil, nil, nil, cfg)
			publicModel := model
			if scenario == "multipart_alias" {
				publicModel = "public-image"
			}
			resolver := service.NewCompositeRouteResolver(compositeRouteRepoStub{routes: []service.CompositeModelRoute{{ID: 1, GroupID: groupID, PublicModel: publicModel, MatchType: service.CompositeRouteMatchExact, TargetPlatform: service.PlatformOpenAI, UpstreamModel: model, Endpoint: service.CompositeRouteEndpointImages, Enabled: true}}})
			router := gin.New()
			router.Use(func(c *gin.Context) {
				c.Set(string(servermiddleware.ContextKeyAPIKey), &service.APIKey{ID: 202, GroupID: &groupID, Group: group, User: &service.User{ID: 303}})
				c.Set(string(servermiddleware.ContextKeyUser), servermiddleware.AuthSubject{UserID: 303})
				c.Next()
			})
			router.Use(compositeTargetPlatformMiddleware(resolver))
			router.POST("/v1/images/generations", imagesHandler.Images)
			router.POST("/v1/images/edits", imagesHandler.Images)
			endpoint, contentType := "/v1/images/generations", "application/json"
			body := []byte(fmt.Sprintf(`{"model":%q,"prompt":"draw","size":"1024x1024"}`, publicModel))
			if scenario == "json_edit" {
				endpoint = "/v1/images/edits"
				body = []byte(fmt.Sprintf(`{"model":%q,"prompt":"draw","images":[{"image_url":"https://source.example/input.png"}]}`, publicModel))
			}
			if scenario == "multipart_alias" {
				endpoint = "/v1/images/edits"
				var buf bytes.Buffer
				writer := multipart.NewWriter(&buf)
				require.NoError(t, writer.WriteField("model", publicModel))
				require.NoError(t, writer.WriteField("prompt", "draw"))
				part, err := writer.CreateFormFile("image", "input.png")
				require.NoError(t, err)
				_, err = part.Write([]byte("fixture-image"))
				require.NoError(t, err)
				require.NoError(t, writer.Close())
				body, contentType = buf.Bytes(), writer.FormDataContentType()
			}
			req := httptest.NewRequest(http.MethodPost, endpoint, bytes.NewReader(body))
			req.Header.Set("Content-Type", contentType)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if scenario == "disabled" || scenario == "native_only" || scenario == "restricted" {
				if scenario == "disabled" {
					require.Equal(t, http.StatusForbidden, rec.Code)
				} else {
					require.Equal(t, http.StatusServiceUnavailable, rec.Code, rec.Body.String())
				}
				require.Empty(t, upstream.accountIDs)
				require.Empty(t, usage.logs)
				return
			}
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Equal(t, []int64{3}, upstream.accountIDs)
			require.Contains(t, string(upstream.body), model)
			require.Contains(t, rec.Body.String(), "aW1hZ2U=")
			require.Len(t, usage.logs, 1, "the image must reach usage recording, not just return HTTP 200")
			require.Equal(t, 1, usage.logs[0].ImageCount)
			require.InDelta(t, price, usage.logs[0].ActualCost, 1e-9)
			require.Equal(t, publicModel, usage.logs[0].RequestedModel)
		})
	}
}

// One real API-key auth middleware and one public allowlist for every family.
// Provider dispatch is recorded here; provider forwarding/settlement is tested separately.
func TestUnifiedImageKeyRouting(t *testing.T) {
	const key = "test-unified-images-key"
	gid := int64(102)
	group := &service.Group{ID: gid, Platform: service.PlatformComposite, Status: service.StatusActive, AllowImageGeneration: true, Hydrated: true, RateMultiplier: 1, SubscriptionType: service.SubscriptionTypeStandard}
	group.ModelAllowlist.Enabled = true
	rows := []struct{ model, platform, target string }{
		{"gpt-image-2", "openai", "gpt-image-2"},
		{"gpt-image-2.5-flare", "openai", "gpt-image-2.5-flare"},
		{"gpt-image-2.6-sunburst", "openai", "gpt-image-2.6-sunburst"},
		{"Nano Banana", "openai", "Nano Banana"},
		{"Nano Banana Pro", "openai", "Nano Banana Pro"},
		{"Seedream 5.0 Pro", "openai", "Seedream 5.0 Pro"},
		{"Seedream 5.5", "openai", "Seedream 5.5"},
		{"Midjourney V7", "openai", "Midjourney V7"},
		{"Midjourney V8.2", "openai", "Midjourney V8.2"},
		{"draw-grok", "grok", "grok-imagine-image"},
		{"draw-gemini", "gemini", "gemini-3.1-flash-image"},
	}
	var routes []service.CompositeModelRoute
	for i, r := range rows {
		group.ModelAllowlist.Models = append(group.ModelAllowlist.Models, r.model)
		routes = append(routes, service.CompositeModelRoute{ID: int64(i + 1), GroupID: gid, PublicModel: r.model, UpstreamModel: r.target, Endpoint: "images", MatchType: "exact", TargetPlatform: r.platform, Enabled: true})
	}
	k := &service.APIKey{ID: 27, UserID: 8, Key: key, Group: group, GroupID: &gid, Status: service.StatusActive, User: &service.User{ID: 8, Status: service.StatusActive, Balance: 100}}
	cfg := &config.Config{RunMode: config.RunModeStandard}
	keys := service.NewAPIKeyService(&keyBillingRouteAPIKeyRepo{apiKey: k}, nil, &keyBillingRouteGroupRepo{group: group}, nil, nil, nil, cfg)
	router := gin.New()
	router.Use(gin.HandlerFunc(servermiddleware.NewAPIKeyAuthMiddleware(keys, nil, cfg)), servermiddleware.GroupModelAllowlist(), servermiddleware.RejectConflictingRequestFields(), compositeTargetPlatformMiddleware(service.NewCompositeRouteResolver(compositeRouteRepoStub{routes: routes})))
	calls := 0
	record := func(p string) gin.HandlerFunc {
		return func(c *gin.Context) {
			calls++
			actual, _ := servermiddleware.GetAPIKeyFromContext(c)
			require.Equal(t, k.ID, actual.ID)
			target, _ := service.ResolvedUpstreamModelFromContext(c.Request.Context())
			c.String(200, p+":"+target)
		}
	}
	router.POST("/v1/images/generations", func(c *gin.Context) { dispatchImagesGateway(c, record("openai"), record("grok"), record("gemini")) })
	post := func(model, token string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", "/v1/images/generations", strings.NewReader(fmt.Sprintf(`{"model":%q,"prompt":"cup"}`, model)))
		r.Header.Set("Authorization", "Bearer "+token)
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	for _, r := range rows {
		w := post(r.model, key)
		require.Equal(t, 200, w.Code, w.Body.String())
		require.Equal(t, r.platform+":"+r.target, w.Body.String())
	}
	require.GreaterOrEqual(t, post("gpt-unauthorized", key).Code, 400)
	require.Equal(t, 401, post(rows[0].model, "wrong").Code)
	require.Equal(t, len(rows), calls)
}

func TestCompositeGrokEditRoutesPublicAliasAndPreservesReference(t *testing.T) {
	const alias, target = "draw-grok", "grok-imagine-image"
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(string(servermiddleware.ContextKeyAPIKey), &service.APIKey{Group: &service.Group{ID: 1, Platform: service.PlatformComposite}})
	})
	router.Use(compositeTargetPlatformMiddleware(service.NewCompositeRouteResolver(compositeRouteRepoStub{routes: []service.CompositeModelRoute{{GroupID: 1, PublicModel: alias, UpstreamModel: target, TargetPlatform: service.PlatformGrok, Endpoint: "images", MatchType: "exact", Enabled: true}}})))
	router.POST("/v1/images/edits", func(c *gin.Context) {
		require.Equal(t, target, c.PostForm("model"))
		f, err := c.FormFile("image")
		require.NoError(t, err)
		r, err := f.Open()
		require.NoError(t, err)
		defer r.Close()
		b, err := io.ReadAll(r)
		require.NoError(t, err)
		require.Equal(t, "reference-bytes", string(b))
		public, ok := service.RequestedPublicModelFromContext(c.Request.Context())
		require.True(t, ok)
		require.Equal(t, alias, public)
		c.Status(200)
	})
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	require.NoError(t, w.WriteField("model", alias))
	p, err := w.CreateFormFile("image", "img.png")
	require.NoError(t, err)
	_, err = p.Write([]byte("reference-bytes"))
	require.NoError(t, err)
	require.NoError(t, w.Close())
	r := httptest.NewRequest("POST", "/v1/images/edits", &b)
	r.Header.Set("Content-Type", w.FormDataContentType())
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, r)
	require.Equal(t, 200, rec.Code)
}
