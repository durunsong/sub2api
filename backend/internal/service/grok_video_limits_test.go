//go:build unit

package service

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/xai"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestGrokVideoPaidCreateLimits(t *testing.T) {
	t.Setenv(xai.EnvAllowUnsafeURLOverrides, "true")
	const base = "grok-imagine-video"
	const full = "grok-imagine-video-1.5"
	const lite = "grok-imagine-video-1.5-lite"
	refs := func(n int) any {
		a := make([]map[string]string, n)
		for i := range a {
			a[i] = map[string]string{"file_id": "file-1"}
		}
		return a
	}
	for _, tc := range []struct {
		name, model, target string
		fields              map[string]any
		tier                string
		seconds             int
	}{
		{"defaults", base, "", nil, "480p", 8},
		{"direct duration", base, "", map[string]any{"duration": 3, "resolution": "hd"}, "720p", 3},
		{"base max", base, "", map[string]any{"duration": 15, "resolution": "720p"}, "720p", 15},
		{"mapped lite single", "custom", lite, map[string]any{"image": map[string]string{"file_id": "i"}, "resolution": "fhd", "duration": 1}, "1080p", 1},
		{"mapped full alias", "custom", "x-ai/grok-video-1.5", map[string]any{"resolution": "1080p"}, "1080p", 8},
		{"mapped down", full, base, map[string]any{"resolution": "1080p"}, "", 0},
		{"mapped up still uses base billing", base, full, map[string]any{"resolution": "1080p"}, "", 0},
		{"lite preview alias", "xai/grok-imagine-video-1.5-lite-preview", "", map[string]any{"reference_images": refs(1)}, "", 0},
		{"opaque target retains declared capabilities", full, "vendor-video", map[string]any{"resolution": "1080p"}, "1080p", 8},
		{"pinned plus full ref list", full, "", map[string]any{"image": map[string]string{"file_id": "f"}, "last_frame": map[string]string{"file_id": "l"}, "reference_images": refs(14), "duration": 15}, "480p", 15},
		{"base refs", base, "", map[string]any{"reference_images": refs(7), "duration": 10}, "480p", 10},
		{"base ref count", base, "", map[string]any{"reference_images": refs(8)}, "", 0},
		{"base ref time", base, "", map[string]any{"reference_images": refs(1), "duration": 11}, "", 0},
		{"full refs", full, "", map[string]any{"reference_images": refs(14), "duration": 15, "resolution": "720p"}, "720p", 15},
		{"full ref count", full, "", map[string]any{"reference_images": refs(15)}, "", 0},
		{"last frame", full, "", map[string]any{"last_frame": map[string]string{"file_id": "i"}, "resolution": "1080p"}, "", 0},
		{"base pinned", base, "", map[string]any{"last_frame": map[string]string{"url": "u"}}, "", 0},
		{"mapped lite reference", full, lite, map[string]any{"reference_images": refs(1)}, "", 0},
		{"full voice", full, "", map[string]any{"reference_audios": []map[string]string{{"voice_id": "eve"}}, "resolution": "1080p"}, "", 0},
		{"full keyframes", full, "", map[string]any{"keyframes": refs(1), "resolution": "1080p"}, "", 0},
		{"unknown resolution", full, "", map[string]any{"resolution": "2k"}, "", 0},
		{"zero", base, "", map[string]any{"duration": 0}, "", 0},
		{"long", full, "", map[string]any{"duration": 16}, "", 0},
		{"fraction", full, "", map[string]any{"duration": 3.1}, "", 0},
		{"duration type", full, "", map[string]any{"duration": "3"}, "", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fields := tc.fields
			if fields == nil {
				fields = map[string]any{}
			}
			fields["model"] = tc.model
			body, err := json.Marshal(fields)
			require.NoError(t, err)
			acct := &Account{Platform: PlatformGrok, Type: AccountTypeAPIKey, Credentials: map[string]any{"api_key": "test", "base_url": "https://xai.test/v1"}}
			if tc.target != "" {
				acct.Credentials["model_mapping"] = map[string]any{tc.model: tc.target}
			}
			up := &httpUpstreamRecorder{resp: &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(`{"request_id":"fake"}`))}}
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest("POST", "/v1/videos/generations", bytes.NewReader(body))
			svc := &OpenAIGatewayService{httpUpstream: up}
			res, err := svc.ForwardGrokMedia(context.Background(), c, acct, GrokMediaEndpointVideosGenerations, "", body, "application/json")
			if tc.tier == "" {
				require.ErrorAs(t, err, new(*GrokMediaInputValidationError))
				require.Empty(t, up.requests)
				return
			}
			require.NoError(t, err)
			require.Len(t, up.requests, 1)
			require.Equal(t, tc.tier, res.VideoResolution)
			require.Equal(t, tc.seconds, res.VideoDurationSeconds)
			if _, ok := fields["resolution"]; ok {
				require.Equal(t, tc.tier, gjson.GetBytes(up.lastBody, "resolution").String())
			}
		})
	}
}

func TestGrokVideoEffectiveLimits(t *testing.T) {
	const full = "GROK/grok-imagine-video-1.5-preview"
	const lite = "x-ai/grok-imagine-video-1.5-lite"
	const classic = "xai/grok-imagine-video-preview"
	for _, tc := range []struct {
		name           string
		ref            bool
		models         []string
		res, sec, refs int
		last           bool
	}{
		{"preview with vendor ID", true, []string{"custom", full}, 720, 15, 14, true},
		{"classic billing", true, []string{"public", full, classic}, 720, 10, 7, false},
		{"lite plus classic", false, []string{lite, classic}, 720, 15, 0, false},
		{"lite billing", true, []string{full, lite}, 0, 0, 0, false},
		{"no known model", false, []string{"vendor", "public"}, 720, 15, 7, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r, s, n, last := GrokVideoEffectiveLimits(tc.ref, tc.models...)
			require.Equal(t, tc.res, r)
			require.Equal(t, tc.sec, s)
			require.Equal(t, tc.refs, n)
			require.Equal(t, tc.last, last)
		})
	}
}

func TestGrokVideoCreateRequiresUnambiguousFields(t *testing.T) {
	for _, body := range []string{`{`, `[]`, `{"duration":1,"duration":2}`, `{"Resolution":"hd"}`, `{"lastFrame":{"file_id":"f"}}`, `{"reference_images":{}}`, `{"duration":null}`} {
		_, err := prepareGrokVideoCreate([]byte(body), "grok-imagine-video-1.5")
		require.ErrorAs(t, err, new(*GrokMediaInputValidationError), body)
	}
}
