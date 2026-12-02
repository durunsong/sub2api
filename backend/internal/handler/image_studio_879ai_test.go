package handler

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestImageStudio879Capabilities(t *testing.T) {
	for _, tc := range []struct {
		model string
		sizes []string
	}{
		{"Midjourney V7", []string{"1024x1024", "1024x576", "576x1024"}},
		{"Midjourney V8.2", []string{"1024x1024", "1024x576", "576x1024"}},
		{"Nano Banana", []string{"1024x1024", "2048x2048", "4096x4096"}},
		{"Nano Banana 2", []string{"1024x1024", "2048x2048", "4096x4096"}},
		{"Nano Banana 2.1", []string{"1024x1024", "2048x2048", "4096x4096"}},
		{"Nano Banana Pro", []string{"1024x1024", "2048x2048", "4096x4096"}},
		{"Nano Banana 2.1 4K", []string{"4096x4096"}},
		{"Seedream 5.0 Pro", []string{"1024x1024", "2048x2048"}},
		{"Seedream 5.5", []string{"1024x1024", "1280x720", "2048x2048"}},
	} {
		t.Run(tc.model, func(t *testing.T) {
			for _, platform := range []string{service.PlatformOpenAI, service.PlatformComposite} {
				require.Equal(t, "images", imageStudioProtocol(platform, tc.model))
				m := studioModel(service.Group{ID: 1, Platform: platform}, tc.model, "images")
				require.Equal(t, 1, m.MaxImages)
				require.Equal(t, 3, m.MaxReferences)
				require.Empty(t, m.Qualities)
				require.False(t, m.SupportsMask)
				require.False(t, m.SupportsCustomSize)
				for _, size := range tc.sizes {
					require.Contains(t, m.Sizes, size)
				}
				body, _, _, err := buildImageStudioRequest(m, imageStudioGenerateRequest{Prompt: "draw"})
				require.NoError(t, err)
				var payload map[string]any
				require.NoError(t, json.Unmarshal(body, &payload))
				require.Equal(t, tc.model, payload["model"])
				require.NotContains(t, payload, "quality")
				require.NotContains(t, payload, "output_format")
				if tc.model == "Nano Banana 2.1 4K" {
					require.Equal(t, "4096x4096", payload["size"])
					require.NotContains(t, m.Sizes, "1024x1024")
				}
				for _, input := range []imageStudioGenerateRequest{{Prompt: "draw", N: 2}, {Prompt: "draw", Quality: "high"}, {Prompt: "draw", Size: "4000x4000"}, {Prompt: "draw", Mask: testStudioPNG, References: []string{testStudioPNG}}, {Prompt: "draw", References: []string{testStudioPNG, testStudioPNG, testStudioPNG, testStudioPNG}}} {
					_, _, _, err := buildImageStudioRequest(m, input)
					require.Error(t, err)
				}
				_, path, contentType, err := buildImageStudioRequest(m, imageStudioGenerateRequest{Prompt: "edit", References: []string{testStudioPNG, testStudioPNG, testStudioPNG}})
				require.NoError(t, err)
				require.Equal(t, "/v1/images/edits", path)
				require.Contains(t, contentType, "multipart/form-data")
			}
			require.Empty(t, imageStudioProtocol(service.PlatformGemini, tc.model))
		})
	}
	require.Equal(t, int64(42<<20), int64(imageStudioMaxBody))
}

// Exercise the handoff from the studio payload builder to the gateway parser.
func TestImageStudio879GatewayAcceptsStudioPayload(t *testing.T) {
	for _, id := range []string{"Nano Banana", "Nano Banana 2", "Nano Banana 2.1", "Nano Banana 2.1 4K", "Nano Banana Pro", "Seedream 5.0 Pro", "Seedream 5.5", "Midjourney V7", "Midjourney V8.2"} {
		t.Run(id, func(t *testing.T) {
			model := studioModel(service.Group{ID: 1, Platform: service.PlatformOpenAI}, id, "images")
			for _, refs := range [][]string{nil, {testStudioPNG}} {
				body, path, contentType, err := buildImageStudioRequest(model, imageStudioGenerateRequest{Prompt: "A blue cup on a white table", Size: model.Sizes[0], N: 1, References: refs})
				require.NoError(t, err)
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequest("POST", path, bytes.NewReader(body))
				c.Request.Header.Set("Content-Type", contentType)
				parsed, err := (&service.OpenAIGatewayService{}).ParseOpenAIImagesRequest(c, body)
				require.NoError(t, err)
				require.Equal(t, id, parsed.Model)
				require.Equal(t, service.OpenAIImagesCapabilityAPIKey, parsed.RequiredCapability)
				require.Len(t, parsed.Uploads, len(refs))
			}
		})
	}
}
