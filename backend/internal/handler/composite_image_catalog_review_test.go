//go:build unit

package handler

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestCompositeImageCatalogReview(t *testing.T) {
	const (
		low   = "gemini-2.5-flash-image"
		high  = "gemini-3.1-flash-image"
		slash = "art/fast"
	)
	account := func(platform string, mappings map[string]any) service.Account {
		return service.Account{ID: 1, Platform: platform, Type: service.AccountTypeAPIKey, Status: service.StatusActive, Schedulable: true, Credentials: map[string]any{"model_mapping": mappings}}
	}
	route := func(name, endpoint, platform, target string) service.CompositeModelRoute {
		return service.CompositeModelRoute{GroupID: 1, PublicModel: name, MatchType: "exact", Endpoint: endpoint, TargetPlatform: platform, UpstreamModel: target, Enabled: true}
	}
	setup := func(t *testing.T, name string, accounts []service.Account, relay http.Handler, routes ...service.CompositeModelRoute) (*ImageStudioHandler, *service.Group) {
		h, _, groups, _ := newStudioForTest(t, "", relay)
		g := &groups.groups[0]
		g.Platform = service.PlatformComposite
		g.ModelAllowlist = service.GroupModelAllowlist{Enabled: true, Models: []string{name}}
		h.gateway = newGatewayModelsHandlerForTest(&gatewayModelsAccountRepoStub{byGroup: map[int64][]service.Account{1: accounts}}, &gatewayModelsRouteRepoStub{routes: routes})
		return h, g
	}
	catalog := func(t *testing.T, h *ImageStudioHandler) []imageStudioModel {
		t.Helper()
		c, e := h.catalog(context.Background(), 7, false)
		require.NoError(t, e)
		return c.Models
	}
	submit := func(h *ImageStudioHandler, name, size string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 7})
		b, _ := json.Marshal(imageStudioGenerateRequest{ModelID: studioModelID(1, name), Prompt: "cup", Size: size})
		c.Request = httptest.NewRequest("POST", "/generate", strings.NewReader(string(b)))
		h.Generate(c)
		return w
	}
	public := func(t *testing.T, h *ImageStudioHandler, g *service.Group) []string {
		t.Helper()
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("GET", "/v1/models", nil)
		c.Set(string(middleware.ContextKeyAPIKey), &service.APIKey{Group: g, GroupID: &g.ID})
		h.gateway.Models(c)
		require.Equal(t, 200, w.Code)
		var list gatewayModelsResponseForTest
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &list))
		return modelIDsForTest(list.Data)
	}
	t.Run("slash alias stays in body, not native path or single-platform permissions", func(t *testing.T) {
		calls := 0
		relay := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			calls++
			require.Equal(t, "/v1/images/generations", r.URL.Path)
			var body struct{ Model string }
			require.NoError(t, json.NewDecoder(r.Body).Decode(&body))
			require.Equal(t, slash, body.Model)
			_, _ = io.WriteString(w, `{"data":[{"b64_json":"`+testStudioPNGData+`"}]}`)
		})
		h, g := setup(t, slash, []service.Account{account("openai", map[string]any{"gpt-image-2": "gpt-image-2", slash: "gpt-image-2"})}, relay, route(slash, "images", "openai", "gpt-image-2"))
		require.Equal(t, []string{slash}, public(t, h, g))
		models := catalog(t, h)
		require.Len(t, models, 1)
		require.Equal(t, "images", models[0].Protocol)
		w := submit(h, slash, "1024x1024")
		require.Equal(t, 200, w.Code, w.Body.String())
		require.Equal(t, 1, calls)
		g.Platform = service.PlatformOpenAI
		require.Empty(t, catalog(t, h))
		require.Equal(t, 403, submit(h, slash, "").Code)
		h, _ = setup(t, slash, []service.Account{account("gemini", nil)}, nil, route(slash, "gemini", "gemini", high))
		require.Empty(t, catalog(t, h))
	})
	t.Run("existing manual protocols and unmapped native defaults", func(t *testing.T) {
		for _, tc := range []struct{ name, model, endpoint, platform, target, override, want string }{
			{"detected Gemini defaults to native", high, "", "gemini", high, "", "gemini"},
			{"manual images for detected Gemini", high, "", "gemini", high, "images", "images"},
			{"manual native for unrecognized image family", "draw", "any", "gemini", "experimental-render", "gemini", "gemini"},
			{"manual Images for compatible model lacking OpenAI auto-detection", "draw", "any", "openai", "grok-imagine-image", "images", "images"},
			{"manual images for generic route", "draw", "any", "gemini", high, "images", "images"},
			{"manual native with Images prefix", high, "prefix", "gemini", high, "gemini", "gemini"},
			{"exact Images pins endpoint", "draw", "images", "gemini", high, "gemini", "images"},
			{"exact native pins endpoint", "draw", "gemini", "gemini", high, "images", "gemini"},
			{"native override cannot move OpenAI to a native URL", "draw", "any", "openai", "gpt-image-2", "gemini", "images"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				var routes []service.CompositeModelRoute
				if tc.endpoint != "" {
					r := route(tc.model, tc.endpoint, tc.platform, tc.target)
					if tc.endpoint == "prefix" {
						r.PublicModel = "gemini-3."
						r.MatchType = "prefix"
						r.Endpoint = "images"
					}
					routes = append(routes, r)
				}
				h, _ := setup(t, tc.model, []service.Account{account(tc.platform, nil)}, nil, routes...)
				if tc.override != "" {
					require.NoError(t, h.settings.SetImageStudioConfig(context.Background(), service.ImageStudioConfig{Enabled: true, Models: []service.ImageStudioModelConfig{{GroupID: 1, Model: tc.model, Label: "my image", Enabled: true, Protocol: tc.override}}}))
				}
				m := catalog(t, h)
				require.Len(t, m, 1)
				require.Equal(t, tc.want, m[0].Protocol)
				if tc.override != "" {
					require.Equal(t, "my image", m[0].Label)
				}
				_, path, _, err := buildImageStudioRequest(m[0], imageStudioGenerateRequest{Prompt: "cup", Size: m[0].Sizes[0]})
				require.NoError(t, err)
				if tc.want == "images" {
					require.Equal(t, "/v1/images/generations", path)
				} else {
					require.Equal(t, "/v1beta/models/"+tc.model+":generateContent", path)
				}
			})
		}
	})
	t.Run("ignore only the native Images accounts excluded by the scheduler", func(t *testing.T) {
		text := account("gemini", map[string]any{high: "gemini-3-pro"})
		image := account("gemini", map[string]any{high: low})
		image.ID = 2
		for _, accounts := range [][]service.Account{{text, image}, {image, text}} {
			h, _ := setup(t, "draw", accounts, nil, route("draw", "images", "gemini", high))
			m := catalog(t, h)
			require.Len(t, m, 1)
			require.Equal(t, low, m[0].canonicalModel)
			require.Equal(t, compositeGeminiStudioSizes(low), m[0].Sizes)
		}
		// Unlike API keys, native OAuth forwards the input even when credentials contain a mapping.
		text.Type = service.AccountTypeOAuth
		h, _ := setup(t, "draw", []service.Account{text}, nil, route("draw", "images", "gemini", high))
		m := catalog(t, h)
		require.Len(t, m, 1)
		require.Equal(t, compositeGeminiStudioSizes(high), m[0].Sizes)
	})
	for _, pair := range [][2]string{{low, high}, {high, low}} {
		t.Run("size intersection "+pair[0], func(t *testing.T) {
			relay := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				b, e := io.ReadAll(r.Body)
				require.NoError(t, e)
				_, e = compositeGeminiImagePayload(pair[0], r.Header.Get("Content-Type"), false, b)
				require.NoError(t, e)
				_, _ = io.WriteString(w, `{"data":[{"b64_json":"`+testStudioPNGData+`"}]}`)
			})
			h, _ := setup(t, "draw", []service.Account{account("gemini", map[string]any{pair[0]: pair[1]})}, relay, route("draw", "images", "gemini", pair[0]))
			m := catalog(t, h)
			require.Len(t, m, 1)
			require.Equal(t, compositeGeminiStudioSizes(low), m[0].Sizes)
			require.Equal(t, 400, submit(h, "draw", "2048x1152").Code)
			for _, size := range m[0].Sizes {
				w := submit(h, "draw", size)
				require.Equal(t, 200, w.Code, w.Body.String())
			}
		})
	}
	t.Run("native specific before any, images specific before native", func(t *testing.T) {
		rs := []service.CompositeModelRoute{route("draw", "any", "gemini", low), route("draw", "gemini", "gemini", high)}
		accounts := []service.Account{account("gemini", nil)}
		h, _ := setup(t, "draw", accounts, nil, rs...)
		m := catalog(t, h)
		require.Len(t, m, 1)
		require.Equal(t, "gemini", m[0].Protocol)
		require.Contains(t, m[0].Sizes, "4K")
		_, p, _, e := buildImageStudioRequest(m[0], imageStudioGenerateRequest{Prompt: "cup", Size: "4K"})
		require.NoError(t, e)
		require.Equal(t, "/v1beta/models/draw:generateContent", p)
		h, _ = setup(t, "draw", accounts, nil, append(rs, route("draw", "images", "gemini", low))...)
		m = catalog(t, h)
		require.Len(t, m, 1)
		require.Equal(t, "images", m[0].Protocol)
		require.Equal(t, compositeGeminiStudioSizes(low), m[0].Sizes)
	})
	for _, tc := range []struct {
		name     string
		accounts []service.Account
	}{
		{"no accounts", nil},
		{"wrong platform", []service.Account{account("openai", nil)}},
		{"unsupported target", []service.Account{account("gemini", map[string]any{"other": "other"})}},
		{"conflicting accounts", []service.Account{account("gemini", map[string]any{high: high}), account("gemini", map[string]any{high: low})}},
		{"only text accounts", []service.Account{account("gemini", map[string]any{high: "gemini-3-pro"}), account("gemini", map[string]any{high: "gemini-3.5-flash"})}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h, g := setup(t, "draw", tc.accounts, nil, route("draw", "images", "gemini", high))
			require.Equal(t, []string{"draw"}, public(t, h, g))
			require.Empty(t, catalog(t, h))
			require.Equal(t, 403, submit(h, "draw", "").Code)
		})
	}
}
