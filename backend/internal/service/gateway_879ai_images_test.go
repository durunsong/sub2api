//go:build unit

package service

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

var gateway879Models = []string{"Midjourney V7", "Midjourney V8.2", "Nano Banana", "Nano Banana 2", "Nano Banana 2.1", "Nano Banana 2.1 4K", "Nano Banana Pro", "Seedream 5.0 Pro", "Seedream 5.5"}

func TestCompatibleImages879APIKeyOnly(t *testing.T) {
	for _, model := range gateway879Models {
		t.Run(model, func(t *testing.T) {
			body := []byte(`{"model":"` + model + `","prompt":"draw","n":1}`)
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest("POST", "/v1/images/generations", bytes.NewReader(body))
			parsed, err := (&OpenAIGatewayService{}).ParseOpenAIImagesRequest(c, body)
			require.NoError(t, err)
			require.Equal(t, model, parsed.Model)
			require.Equal(t, OpenAIImagesCapabilityAPIKey, parsed.RequiredCapability)
			require.Equal(t, OpenAIImagesCapabilityAPIKey, (&OpenAIImagesRequest{}).RequiredCapabilityForModel(model))
			require.False(t, isOpenAIImageGenerationModel(model))
			for _, typ := range []string{AccountTypeOAuth, AccountTypeSetupToken} {
				account := &Account{Platform: PlatformOpenAI, Type: typ}
				require.False(t, account.SupportsOpenAIImageCapability(parsed.RequiredCapability))
				_, err = (&OpenAIGatewayService{}).ForwardImages(c.Request.Context(), c, account, body, parsed, "")
				require.Error(t, err)
			}
		})
	}
	for _, model := range []string{"Midjourney V9", "Nano Banana 3", "Seedream 5.6", "random-image", "nano banana"} {
		require.Error(t, validateCompatibleImagesModel(model))
	}
}

func TestOpenAIImages879ForwardAndNoPaidFailover(t *testing.T) {
	for _, status := range []int{200, 302, 400, 429, 500, 503} {
		for _, alias := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/alias=%t", status, alias), func(t *testing.T) {
				model := "Midjourney V8.2"
				public := model
				if alias {
					public = "studio-mj"
				}
				body := []byte(`{"model":"` + public + `","prompt":"private prompt","n":1,"size":"1024x1024"}`)
				rec := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(rec)
				ctx := WithImageStudioModel(context.Background(), public, model)
				c.Request = httptest.NewRequest("POST", "/v1/images/generations", bytes.NewReader(body)).WithContext(ctx)
				c.Request.Header.Set("Content-Type", "application/json")
				response := `{"error":"private prompt https://private.example?token=secret"}`
				if status == 200 {
					response = `{"data":[{"b64_json":"eA=="},{"b64_json":"eA=="},{"b64_json":"eA=="},{"b64_json":"eA=="}]}`
				}
				upstream := &httpUpstreamRecorder{resp: &http.Response{StatusCode: status, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(response))}}
				svc := &OpenAIGatewayService{cfg: &config.Config{}, httpUpstream: upstream}
				parsed, err := svc.ParseOpenAIImagesRequest(c, body)
				require.NoError(t, err)
				account := &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"api_key": "fixture", "base_url": "https://gateway.example", "model_mapping": map[string]any{public: model}}}
				result, err := svc.ForwardImages(ctx, c, account, body, parsed, "")
				require.NotNil(t, upstream.lastReq)
				require.Len(t, upstream.requests, 1)
				require.Equal(t, model, gjson.GetBytes(upstream.lastBody, "model").String())
				require.Equal(t, "/v1/images/generations", upstream.lastReq.URL.Path)
				require.True(t, HTTPUpstreamRedirectsDisabled(upstream.lastReq.Context()))
				if status == 200 {
					require.NoError(t, err)
					require.Equal(t, 4, result.ImageCount)
					return
				}
				require.Error(t, err)
				var failover *UpstreamFailoverError
				require.NotErrorAs(t, err, &failover)
				require.NotContains(t, rec.Body.String(), "private")
				require.NotContains(t, err.Error(), "secret")
			})
		}
	}
}

func TestOpenAIImages879RejectDefaultBaseAndNativeOptions(t *testing.T) {
	for _, base := range []string{"", "https://api.openai.com/v1", "https://API.OPENAI.COM./v1", "//images.example/v1"} {
		body := []byte(`{"model":"Nano Banana","prompt":"draw"}`)
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/v1/images/generations", bytes.NewReader(body))
		svc := &OpenAIGatewayService{cfg: &config.Config{}}
		parsed, err := svc.ParseOpenAIImagesRequest(c, body)
		require.NoError(t, err)
		_, err = svc.ForwardImages(c.Request.Context(), c, &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"base_url": base}}, body, parsed, "")
		require.ErrorContains(t, err, "custom")
	}
	for _, field := range []string{`"quality":"high"`, `"output_format":"png"`, `"stream":true`, `"mask":"x"`} {
		body := []byte(`{"model":"Nano Banana","prompt":"draw",` + field + `}`)
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/v1/images/generations", bytes.NewReader(body))
		_, err := (&OpenAIGatewayService{}).ParseOpenAIImagesRequest(c, body)
		require.Error(t, err)
	}
}

func TestRecordUsage879ImageSettlement(t *testing.T) {
	for _, platform := range []string{PlatformOpenAI, PlatformComposite} {
		for _, model := range []string{"Midjourney V7", "Midjourney V8.2", "Nano Banana", "gpt-image-2"} {
			for _, count := range []int{1, 4} {
				for _, alias := range []bool{false, true} {
					t.Run(fmt.Sprintf("%s/%s/%d/alias=%t", platform, model, count, alias), func(t *testing.T) {
						usageRepo := &openAIRecordUsageLogRepoStub{inserted: true}
						userRepo := &openAIRecordUsageUserRepoStub{}
						subRepo := &openAIRecordUsageSubRepoStub{}
						groupID := int64(77)
						price := 0.25
						public := model
						if alias {
							public = "studio-alias"
						}
						mode := BillingModeImage
						if strings.HasPrefix(model, "Midjourney") || model == "gpt-image-2" {
							mode = BillingModePerRequest
						}
						resolver := newOpenAIImageChannelPricingResolverForTest(t, groupID, public, price)
						group := &Group{ID: groupID, Platform: platform, Status: StatusActive, Hydrated: true, RateMultiplier: 3, ImageCountBilling: true, ImagePrice1K: &price, ImagePrice2K: &price, ImagePrice4K: &price, ModelPricing: []ChannelModelPricing{{Models: []string{public}, BillingMode: mode, PerRequestPrice: &price}}}
						key := &APIKey{ID: 10, GroupID: &groupID, Group: group}
						user := &User{ID: 20}
						account := &Account{ID: 30, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
						sizes := []string{"1024x1024"}
						if count == 4 {
							sizes = []string{"1024x1024", "1024x1024", "2048x2048", "4096x4096"}
						}
						if platform == PlatformOpenAI {
							svc := newOpenAIRecordUsageServiceForTest(usageRepo, userRepo, subRepo, nil)
							svc.resolver = resolver
							require.NoError(t, svc.RecordUsage(context.Background(), &OpenAIRecordUsageInput{Result: &OpenAIForwardResult{RequestID: "879-test", Model: public, UpstreamModel: model, Duration: time.Second, ImageCount: count, ImageEndpoint: true, ImageOutputSizes: sizes}, APIKey: key, User: user, Account: account}))
						} else {
							svc := newGatewayRecordUsageServiceForTest(usageRepo, userRepo, subRepo)
							svc.resolver = resolver
							require.NoError(t, svc.RecordUsage(context.Background(), &RecordUsageInput{Result: &ForwardResult{RequestID: "879-test", Model: public, UpstreamModel: model, Duration: time.Second, ImageCount: count, ImageEndpoint: true, ImageOutputSizes: sizes}, APIKey: key, User: user, Account: account}))
						}
						want := 0.75 * float64(count)
						if strings.HasPrefix(model, "Midjourney") {
							want = 0.75
						}
						require.NotNil(t, usageRepo.lastLog)
						require.InDelta(t, want, usageRepo.lastLog.ActualCost, 1e-12)
						require.InDelta(t, want, userRepo.lastAmount, 1e-12)
						require.Equal(t, count, usageRepo.lastLog.ImageCount)
						quoteSvc := &GatewayService{billingService: resolver.billingService, resolver: resolver}
						quote := quoteSvc.ImageStudioPricing(context.Background(), 0, group, public, model)
						wantMode := "image"
						if strings.HasPrefix(model, "Midjourney") {
							wantMode = "per_request"
						}
						require.Equal(t, wantMode, quote.Mode)
						require.NotNil(t, quote.ImagePrice1K)
						require.InDelta(t, 0.75, *quote.ImagePrice1K, 1e-12)
					})
				}
			}
		}
	}
}

type gateway879AccountRepo struct {
	AccountRepository
	accounts []Account
}

func (r *gateway879AccountRepo) ListSchedulableByGroupID(context.Context, int64) ([]Account, error) {
	return r.accounts, nil
}

func TestImageStudio879MappedCanonical(t *testing.T) {
	for _, model := range gateway879Models {
		account := Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"base_url": "https://images.example/v1", "model_mapping": map[string]any{"studio-alias": model}}}
		svc := &GatewayService{accountRepo: &gateway879AccountRepo{accounts: []Account{account}}}
		canonical, safe := svc.ImageStudioMappedModel(context.Background(), 1, PlatformOpenAI, "studio-alias")
		require.True(t, safe)
		require.Equal(t, model, canonical)
	}
}

func TestRecordUsage879ExplicitImageModeStillCountsImages(t *testing.T) {
	groupID := int64(77)
	price := 0.25
	model := "Midjourney V7"
	resolver := newOpenAIImageChannelPricingResolverForTest(t, groupID, model, price)
	group := &Group{ID: groupID, Hydrated: true, ImageCountBilling: true, ImagePrice1K: &price, ModelPricing: []ChannelModelPricing{{Models: []string{model}, BillingMode: BillingModeImage, PerRequestPrice: &price}}}
	key := &APIKey{GroupID: &groupID, Group: group}
	gateway := &GatewayService{billingService: resolver.billingService, resolver: resolver}
	cost := gateway.calculateImageCost(context.Background(), &ForwardResult{Model: model, ImageCount: 4, ImageEndpoint: true, ImageSize: "1K"}, key, model, 3)
	require.InDelta(t, 3, cost.ActualCost, 1e-12)
	openai := &OpenAIGatewayService{billingService: resolver.billingService, resolver: resolver}
	cost = openai.calculateOpenAIImageCost(context.Background(), model, key, &OpenAIForwardResult{Model: model, ImageCount: 4, ImageEndpoint: true, ImageSize: "1K"}, 3)
	require.InDelta(t, 3, cost.ActualCost, 1e-12)
}

func TestOpenAIImages879RejectUnmoderatedFields(t *testing.T) {
	for _, extra := range []string{`"image":"https://unmoderated.example/image.png"`, `"prompt":"second prompt"`, `"unknown":"field"`} {
		body := []byte(`{"model":"Nano Banana","prompt":"draw",` + extra + `}`)
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/v1/images/generations", bytes.NewReader(body))
		_, err := (&OpenAIGatewayService{}).ParseOpenAIImagesRequest(c, body)
		require.Error(t, err)
	}
	for _, mixed := range []bool{false, true} {
		var b bytes.Buffer
		w := multipart.NewWriter(&b)
		require.NoError(t, w.WriteField("model", "Nano Banana"))
		require.NoError(t, w.WriteField("prompt", "edit"))
		part, err := w.CreateFormFile("image[]", "ref.png")
		require.NoError(t, err)
		_, err = part.Write(b64BackfillPNGBytes)
		require.NoError(t, err)
		if mixed {
			require.NoError(t, w.WriteField("image[]", "https://unmoderated.example/image.png"))
		}
		require.NoError(t, w.Close())
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/v1/images/edits", bytes.NewReader(b.Bytes()))
		c.Request.Header.Set("Content-Type", w.FormDataContentType())
		parsed, err := (&OpenAIGatewayService{}).ParseOpenAIImagesRequest(c, b.Bytes())
		if mixed {
			require.Error(t, err)
			continue
		}
		require.NoError(t, err)
		input := ExtractContentModerationInput(ContentModerationProtocolOpenAIImages, parsed.ModerationBody())
		require.Equal(t, []string{"data:image/png;base64," + base64.StdEncoding.EncodeToString(b64BackfillPNGBytes)}, input.Images)

		upstream := &httpUpstreamRecorder{resp: b64BackfillImageResponse(200, "application/json", []byte(`{"data":[{"b64_json":"eA=="}]}`))}
		svc := &OpenAIGatewayService{cfg: &config.Config{}, httpUpstream: upstream}
		result, err := svc.ForwardImages(c.Request.Context(), c, b64BackfillAccount(false), b.Bytes(), parsed, "")
		require.NoError(t, err)
		require.Equal(t, 1, result.ImageCount)
		require.Equal(t, "/v1/images/edits", upstream.lastReq.URL.Path)
		forwarded := httptest.NewRequest("POST", "/v1/images/edits", bytes.NewReader(upstream.lastBody))
		forwarded.Header.Set("Content-Type", upstream.lastReq.Header.Get("Content-Type"))
		require.NoError(t, forwarded.ParseMultipartForm(1<<20))
		defer forwarded.MultipartForm.RemoveAll()
		require.Equal(t, "Nano Banana", forwarded.FormValue("model"))
		file, _, err := forwarded.FormFile("image[]")
		require.NoError(t, err)
		data, err := io.ReadAll(file)
		require.NoError(t, err)
		require.NoError(t, file.Close())
		require.Equal(t, b64BackfillPNGBytes, data)
	}
}

func TestOpenAIImages879PrivateStudioURLBackfill(t *testing.T) {
	for _, url := range []string{"https://8.8.8.8/result.png", "http://127.0.0.1/private.png"} {
		t.Run(url, func(t *testing.T) {
			ctx := ctxkey.WithNoContentPersistence(context.Background())
			body := []byte(`{"model":"Nano Banana","prompt":"draw","response_format":"b64_json"}`)
			rec := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(rec)
			c.Request = httptest.NewRequest("POST", "/v1/images/generations", bytes.NewReader(body)).WithContext(ctx)
			upstream := &httpUpstreamRecorder{responses: []*http.Response{
				b64BackfillImageResponse(200, "application/json", []byte(`{"data":[{"url":"`+url+`"}]}`)),
				b64BackfillImageResponse(200, "image/png", b64BackfillPNGBytes),
			}}
			svc := &OpenAIGatewayService{cfg: &config.Config{}, httpUpstream: upstream}
			parsed, err := svc.ParseOpenAIImagesRequest(c, body)
			require.NoError(t, err)
			_, err = svc.ForwardImages(ctx, c, b64BackfillAccount(false), body, parsed, "")
			if strings.Contains(url, "127.0.0.1") {
				require.Error(t, err)
				require.Equal(t, http.StatusBadGateway, rec.Code)
				require.Equal(t, "image_result_unavailable", gjson.GetBytes(rec.Body.Bytes(), "error.code").String())
				require.NotContains(t, rec.Body.String(), url)
				require.Empty(t, gjson.GetBytes(rec.Body.Bytes(), "data.0.b64_json").String())
				require.Equal(t, http.MethodPost, upstream.lastReq.Method)
				return
			}
			require.NoError(t, err)
			require.Equal(t, base64.StdEncoding.EncodeToString(b64BackfillPNGBytes), gjson.GetBytes(rec.Body.Bytes(), "data.0.b64_json").String())
			require.Equal(t, http.MethodGet, upstream.lastReq.Method)
			require.Empty(t, upstream.lastReq.Header.Get("Authorization"))
		})
	}
}

func TestImageStudio879CredentialAndAmbiguousMapping(t *testing.T) {
	for _, typ := range []string{AccountTypeAPIKey, AccountTypeOAuth, AccountTypeSetupToken} {
		for _, alias := range []bool{false, true} {
			model := "Nano Banana"
			public := model
			account := Account{Platform: PlatformOpenAI, Type: typ, Credentials: map[string]any{"base_url": "https://images.example/v1"}}
			if alias {
				public = "studio-alias"
				account.Credentials["model_mapping"] = map[string]any{public: model}
			}
			svc := &GatewayService{accountRepo: &gateway879AccountRepo{accounts: []Account{account}}}
			canonical, safe := svc.ImageStudioMappedModel(context.Background(), 1, PlatformOpenAI, public)
			require.Equal(t, typ == AccountTypeAPIKey, safe)
			if safe {
				require.Equal(t, model, canonical)
			}
		}
	}
	svc := &GatewayService{accountRepo: &gateway879AccountRepo{accounts: []Account{
		{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"base_url": "https://images.example/v1", "model_mapping": map[string]any{"studio-alias": "Nano Banana"}}},
		{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"base_url": "https://images.example/v1", "model_mapping": map[string]any{"studio-alias": "Midjourney V7"}}},
	}}}
	_, safe := svc.ImageStudioMappedModel(context.Background(), 1, PlatformOpenAI, "studio-alias")
	require.False(t, safe)
}

func Test879ImageAccountEligibility(t *testing.T) {
	const target = "Nano Banana"
	groupID := int64(93010)
	for _, public := range []string{target, "studio-alias", "channel-alias"} {
		var channel *ChannelService
		accountModel := public
		if public == "channel-alias" {
			accountModel = "channel-target"
			channel = newTestChannelService(makeStandardRepo(Channel{ID: 1, Status: StatusActive, GroupIDs: []int64{groupID}, ModelMapping: map[string]map[string]string{PlatformOpenAI: {public: accountModel}}}, map[int64]string{groupID: PlatformOpenAI}))
		}
		bad := newOpenAIImageSizeTestAccount(1, 0)
		good := newOpenAIImageSizeTestAccount(2, 5)
		bad.Credentials = map[string]any{"base_url": "https://api.openai.com/v1"}
		good.Credentials = map[string]any{"base_url": "https://images.example/v1"}
		if public != target {
			for _, account := range []*Account{&bad, &good} {
				mapping := map[string]any{accountModel: target}
				if public != accountModel {
					mapping[public] = public
				}
				account.Credentials["model_mapping"] = mapping
			}
		}
		t.Run(public+"/catalog", func(t *testing.T) {
			repo := &gateway879AccountRepo{accounts: []Account{bad}}
			svc := &GatewayService{accountRepo: repo, channelService: channel}
			_, safe := svc.ImageStudioMappedModel(context.Background(), groupID, PlatformOpenAI, public)
			require.False(t, safe)
			repo.accounts = append(repo.accounts, good)
			canonical, safe := svc.ImageStudioMappedModel(context.Background(), groupID, PlatformOpenAI, public)
			require.True(t, safe)
			require.Equal(t, target, canonical)
		})
		for _, mode := range openAIImageSizeSchedulerModes {
			t.Run(public+"/"+mode.name, func(t *testing.T) {
				svc := newOpenAIImageSizeSchedulerTestService(mode, []Account{bad, good}, nil, schedulerTestConcurrencyCache{})
				svc.channelService = channel
				selection, _, err := svc.SelectAccountWithSchedulerForImages(context.Background(), &groupID, "", public, nil, OpenAIImagesCapabilityAPIKey)
				require.NoError(t, err)
				require.Equal(t, good.ID, selection.Account.ID)
			})
		}
	}
}

func TestOpenAIImages879PrivateDelivery(t *testing.T) {
	const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII="
	for _, tc := range []struct {
		name      string
		upstream  int
		body      string
		transport error
		want      int
		code      string
	}{
		{"inline data URL", 200, `{"data":[{"url":"data:image/png;base64,` + png + `"}]}`, nil, 200, ""},
		{"empty output", 200, `{"data":[]}`, nil, 502, "image_result_unavailable"},
		{"partial output", 200, `{"data":[{}, {"b64_json":"` + png + `"}]}`, nil, 502, "image_result_unavailable"},
		{"upstream error", 503, `private body`, nil, 502, "image_upstream_http_error"},
		{"upstream timeout response", 504, `private body`, nil, 502, "image_upstream_http_error"},
		{"interrupted before headers", 0, "", io.ErrUnexpectedEOF, 502, "image_transport_error"},
		{"waiting for headers", 0, "", fmt.Errorf("fixture: %w", context.DeadlineExceeded), 504, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := ctxkey.WithNoContentPersistence(context.Background())
			body := []byte(`{"model":"Nano Banana","prompt":"draw","response_format":"b64_json"}`)
			rec := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(rec)
			c.Request = httptest.NewRequest("POST", "/v1/images/generations", bytes.NewReader(body)).WithContext(ctx)
			up := &httpUpstreamRecorder{err: tc.transport, resp: b64BackfillImageResponse(tc.upstream, "application/json", []byte(tc.body))}
			s := &OpenAIGatewayService{cfg: &config.Config{}, httpUpstream: up}
			parsed, err := s.ParseOpenAIImagesRequest(c, body)
			require.NoError(t, err)
			res, err := s.ForwardImages(ctx, c, b64BackfillAccount(false), body, parsed, "")
			require.Len(t, up.requests, 1)
			if tc.want == 200 {
				require.NoError(t, err)
				require.Equal(t, 1, res.ImageCount)
				require.Equal(t, png, gjson.GetBytes(rec.Body.Bytes(), "data.0.b64_json").String())
				return
			}
			require.Error(t, err)
			require.Nil(t, res)
			require.Equal(t, tc.want, rec.Code)
			require.Equal(t, tc.code, gjson.GetBytes(rec.Body.Bytes(), "error.code").String())
			if tc.code == "image_upstream_http_error" {
				require.EqualValues(t, tc.upstream, gjson.GetBytes(rec.Body.Bytes(), "error.status").Int())
			}
			require.NotContains(t, rec.Body.String(), "private body")
		})
	}
}

func Test879ImageChannelRestrictionIgnoresIneligibleDefaultBase(t *testing.T) {
	groupID := int64(93011)
	channel := newTestChannelService(makeStandardRepo(Channel{
		ID: 1, Status: StatusActive, GroupIDs: []int64{groupID}, RestrictModels: true,
		BillingModelSource: BillingModelSourceUpstream,
		ModelPricing:       []ChannelModelPricing{{Platform: PlatformOpenAI, Models: []string{"Nano Banana"}}},
	}, map[int64]string{groupID: PlatformOpenAI}))
	unsupported := newOpenAIImageSizeTestAccount(1, 0)
	unsupported.Credentials = map[string]any{"base_url": "https://api.openai.com/v1", "model_mapping": map[string]any{"studio-alias": "Nano Banana"}}
	restricted := newOpenAIImageSizeTestAccount(2, 5)
	restricted.Credentials = map[string]any{"base_url": "https://images.example/v1", "model_mapping": map[string]any{"studio-alias": "Seedream 5.5"}}
	for _, mode := range openAIImageSizeSchedulerModes {
		t.Run(mode.name, func(t *testing.T) {
			svc := newOpenAIImageSizeSchedulerTestService(mode, []Account{unsupported, restricted}, nil, schedulerTestConcurrencyCache{})
			svc.channelService = channel
			_, _, err := svc.SelectAccountWithSchedulerForImages(context.Background(), &groupID, "", "studio-alias", nil, OpenAIImagesCapabilityAPIKey)
			require.ErrorIs(t, err, ErrChannelModelRestricted)
		})
	}
}
