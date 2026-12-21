//go:build unit

package handler

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const bridgePNGData = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC"

func TestCompositeGeminiImageContract(t *testing.T) {
	model := "gemini-3.1-flash-image"
	b, err := compositeGeminiImagePayload(model, "application/json", false, []byte(`{"model":"gemini-3.1-flash-image","prompt":"cup","size":"2048x1152","response_format":"b64_json"}`))
	require.NoError(t, err)
	require.Equal(t, "2K", gjson.GetBytes(b, "generationConfig.imageConfig.imageSize").String())
	require.Equal(t, "16:9", gjson.GetBytes(b, "generationConfig.imageConfig.aspectRatio").String())
	require.Equal(t, "cup", gjson.GetBytes(b, "contents.0.parts.0.text").String())
	for _, bad := range []string{`"n":2`, `"size":"123x321"`, `"response_format":"url"`, `"stream":true`, `"mask":"bad"`, `"quality":"high"`} {
		_, err := compositeGeminiImagePayload(model, "application/json", false, []byte(`{"model":"`+model+`","prompt":"cup",`+bad+`}`))
		require.Error(t, err)
	}
}

func TestCompositeGeminiImageEdit(t *testing.T) {
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	require.NoError(t, w.WriteField("model", "draw"))
	require.NoError(t, w.WriteField("prompt", "paint the cup"))
	img, err := base64.StdEncoding.DecodeString(bridgePNGData)
	require.NoError(t, err)
	file, err := w.CreateFormFile("image[]", "cup.png")
	require.NoError(t, err)
	_, err = file.Write(img)
	require.NoError(t, err)
	require.NoError(t, w.Close())
	payload, err := compositeGeminiImagePayload("gemini-3.1-flash-image", w.FormDataContentType(), true, buf.Bytes())
	require.NoError(t, err)
	require.Equal(t, bridgePNGData, gjson.GetBytes(payload, "contents.0.parts.1.inlineData.data").String())
}

type compositeGeminiFixture struct {
	service.HTTPUpstream
	status int
	body   string
	calls  int
}

type compositeImageAccounts struct{ *cachedBillingAccountRepo }

func (*compositeImageAccounts) SetRateLimited(context.Context, int64, time.Time) error { return nil }

func (u *compositeGeminiFixture) Do(req *http.Request, _ string, _ int64, _ int) (*http.Response, error) {
	u.calls++
	return &http.Response{StatusCode: u.status, Header: http.Header{"Content-Type": {"application/json"}, "Retry-After": {"7"}}, Body: io.NopCloser(strings.NewReader(u.body))}, nil
}
func TestCompositeGeminiImagesBilling(t *testing.T) {
	const model = "gemini-3.1-flash-image"
	for _, tc := range []struct {
		name   string
		status int
		body   string
		ok     bool
	}{{"image", 200, `{"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"image/png","data":"` + bridgePNGData + `"}}]}}]}`, true},
		{"snake case", 200, `{"candidates":[{"content":{"parts":[{"inline_data":{"mime_type":"image/png","data":"` + bridgePNGData + `"}}]}}]}`, true},
		{"disabled", 200, "{}", false},
		{"rate limited", 429, "{}", false},
		{"body budget", 200, "{}", false},
		{"corrupt PNG", 200, `{"candidates":[{"content":{"parts":[{"inlineData":{"data":"` + testStudioPNGData + `"}}]}}]}`, false},
		{"filtered image", 200, `{"candidates":[{"finishReason":"SAFETY","content":{"parts":[{"inlineData":{"data":"` + bridgePNGData + `"}}]}}]}`, false},
		{"full image slot", 200, "{}", false},
		{"extra output", 200, `{"candidates":[{"content":{"parts":[{"inlineData":{"data":"` + bridgePNGData + `"}},{"inlineData":{"data":"` + bridgePNGData + `"}}]}}]}`, true},
		{"only thought", 200, `{"candidates":[{"content":{"parts":[{"thought":true,"inlineData":{"mimeType":"image/png","data":"` + bridgePNGData + `"}}]}}]}`, false}, {"no image", 200, `{"candidates":[{"content":{"parts":[{"text":"secret"}]}}]}`, false}, {"unavailable", 503, `{"error":{"message":"secret"}}`, false}} {
		t.Run(tc.name, func(t *testing.T) {
			e := newCachedBillingEnv(t, 500, 900)
			e.group.Platform = service.PlatformComposite
			e.group.AllowImageGeneration = tc.name != "disabled"
			e.group.ImageCountBilling = true
			price := 0.25
			e.group.ImagePrice1K = &price
			twoK := 0.5
			e.group.ImagePrice2K = &twoK
			e.group.ImagePrice4K = &price
			u := &compositeGeminiFixture{status: tc.status, body: tc.body}
			e.h.geminiCompatService = service.NewGeminiMessagesCompatService(&compositeImageAccounts{&cachedBillingAccountRepo{accounts: e.accounts}}, nil, nil, nil, nil, nil, u, nil, &config.Config{})
			images := &OpenAIGatewayHandler{cfg: &config.Config{Gateway: config.GatewayConfig{ImageConcurrency: config.ImageConcurrencyConfig{Enabled: true, MaxConcurrentRequests: 1}}}, imageLimiter: &imageConcurrencyLimiter{}}
			if tc.name == "full image slot" {
				release, ok := images.imageLimiter.TryAcquire(true, 1)
				require.True(t, ok)
				defer release()
			}
			rec := e.serve("POST", "/v1/images/generations", `{"model":"draw","prompt":"cup"}`, nil, func(c *gin.Context) {
				c.Request.Header.Set("Content-Type", "application/json")
				c.Request = c.Request.WithContext(service.WithCompositeRouteDecision(c.Request.Context(), service.CompositeRouteDecision{Matched: true, TargetPlatform: service.PlatformGemini, PublicModel: "draw", UpstreamModel: model}))
				if tc.name == "body budget" {
					ctx, release := pkghttputil.WithRequestBodyMemoryBudget(c.Request.Context(), pkghttputil.NewBodyMemoryBudget(100))
					defer release()
					c.Request = c.Request.WithContext(ctx)
					c.Request.Body = pkghttputil.NewPrereadBody([]byte(`{"model":"draw","prompt":"cup"}`))
				}
				e.h.CompositeGeminiImages(c, images)
			})
			expectedCalls := 1
			if tc.name == "full image slot" {
				require.Equal(t, 429, rec.Code)
			}
			if tc.name == "rate limited" {
				require.Equal(t, 429, rec.Code)
				require.Equal(t, "7", rec.Header().Get("Retry-After"))
			}
			if tc.name == "body budget" {
				require.Equal(t, 503, rec.Code)
			}
			if tc.name == "disabled" || tc.name == "full image slot" || tc.name == "body budget" {
				expectedCalls = 0
			}
			require.Equal(t, expectedCalls, u.calls, rec.Body.String())
			require.NotContains(t, rec.Body.String(), "secret")
			if tc.ok {
				require.Equal(t, 200, rec.Code)
				require.Len(t, gjson.GetBytes(rec.Body.Bytes(), "data").Array(), 1)
				require.Equal(t, bridgePNGData, gjson.GetBytes(rec.Body.Bytes(), "data.0.b64_json").String())
				require.Equal(t, []float64{price}, e.waitForUsage(t, 1))
				require.Equal(t, e.apiKey.ID, e.usage.first().APIKeyID)
				require.Equal(t, "draw", e.usage.first().RequestedModel)
			} else {
				require.GreaterOrEqual(t, rec.Code, 400)
				require.Empty(t, e.usage.totals())
			}
		})
	}
}
func TestCompositeImageStudioRouteAliases(t *testing.T) {
	h, _, groups, _ := newStudioForTest(t, "", nil)
	groups.groups[0].Platform = service.PlatformComposite
	const gm = "gemini-3.1-flash-image"
	routes := &gatewayModelsRouteRepoStub{}
	repo := &gatewayModelsAccountRepoStub{byGroup: map[int64][]service.Account{}}
	want := map[string]string{}
	for i, row := range []struct{ platform, public, target string }{
		{"openai", "gpt-image-2", "gpt-image-2"},
		{"openai", "gpt-image-2.5-flare", "gpt-image-2.5-flare"},
		{"openai", "gpt-image-2.6-sunburst", "gpt-image-2.6-sunburst"},
		{"openai", "Nano Banana", "Nano Banana"},
		{"openai", "Nano Banana Pro", "Nano Banana Pro"},
		{"openai", "Seedream 5.0 Pro", "Seedream 5.0 Pro"},
		{"openai", "Seedream 5.5", "Seedream 5.5"},
		{"openai", "Midjourney V7", "Midjourney V7"},
		{"openai", "Midjourney V8.2", "Midjourney V8.2"},
		{"grok", "my-grok", "grok-imagine-image"},
		{"openai", "compatible-gemini", gm},
		{"gemini", "native-gemini", gm},
	} {
		want[row.public] = row.target
		groups.groups[0].ModelAllowlist.Enabled = true
		groups.groups[0].ModelAllowlist.Models = append(groups.groups[0].ModelAllowlist.Models, row.public)
		routes.routes = append(routes.routes, service.CompositeModelRoute{ID: int64(i + 1), GroupID: 1, PublicModel: row.public, UpstreamModel: row.target, TargetPlatform: row.platform, Endpoint: "images", MatchType: "exact", Enabled: true})
		repo.byGroup[1] = append(repo.byGroup[1], service.Account{ID: int64(i + 1), Platform: row.platform, Type: service.AccountTypeAPIKey, Credentials: map[string]any{"base_url": "https://fixture.example", "model_mapping": map[string]any{row.target: row.target}}})
	}
	const legacy = "legacy-gemini"
	groups.groups[0].ModelAllowlist.Models = append(groups.groups[0].ModelAllowlist.Models, legacy)
	routes.routes = append(routes.routes, service.CompositeModelRoute{GroupID: 1, PublicModel: legacy, UpstreamModel: gm, TargetPlatform: service.PlatformGemini, Endpoint: service.CompositeRouteEndpointGemini, MatchType: "exact", Enabled: true})
	want[legacy] = gm
	h.gateway = newGatewayModelsHandlerForTest(repo, routes)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest("GET", "/v1/models", nil)
	c.Set(string(middleware.ContextKeyAPIKey), &service.APIKey{Group: &groups.groups[0]})
	h.gateway.Models(c)
	var public gatewayModelsResponseForTest
	require.Equal(t, 200, rec.Code)
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &public))
	require.ElementsMatch(t, groups.groups[0].ModelAllowlist.Models, modelIDsForTest(public.Data))
	catalog, err := h.catalog(context.Background(), 7, false)
	require.NoError(t, err)
	got := map[string]string{}
	for _, m := range catalog.Models {
		require.Equal(t, int64(1), m.GroupID)
		if m.Model == legacy {
			require.Equal(t, "gemini", m.Protocol)
		} else {
			require.Equal(t, "images", m.Protocol, m.Model)
		}
		got[m.Model] = m.canonicalModel
	}
	require.Equal(t, want, got)
}

func TestStudioNanoBanana3Sizes(t *testing.T) {
	const model = "gemini-nano-banana-3"
	caps := studioModel(service.Group{Platform: service.PlatformGemini}, model, "gemini")
	require.Equal(t, []string{"1K", "2K", "4K", "8K"}, caps.Sizes)
	require.Contains(t, compositeGeminiStudioSizes(model), "8192x4608")
	for _, size := range []string{"8K", "8192x4608"} {
		body := []byte(`{"model":"draw","prompt":"cup","size":"` + size + `"}`)
		payload, err := compositeGeminiImagePayload(model, "application/json", false, body)
		require.NoError(t, err)
		require.Equal(t, "8K", gjson.GetBytes(payload, "generationConfig.imageConfig.imageSize").String())
		_, err = compositeGeminiImagePayload("gemini-3-pro-image", "application/json", false, body)
		require.Error(t, err)
	}
}
