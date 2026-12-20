package handler

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func productionRouter(h *ImageStudioHandler, action gin.HandlerFunc) *gin.Engine {
	r := gin.New()
	r.POST("/workflow", func(c *gin.Context) { c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 7}) }, h.RequestBodyLimit(), action)
	return r
}

func TestVideoProductionPlan(t *testing.T) {
	calls := 0
	plan := `{"assets":[{"kind":"character","name":"A","description":"blue"}],"episodes":[{"title":"I","shots":[{"prompt":"wide","speech":"hi","seconds":6,"assets":["A"]}]}]}`
	h, users, _, _ := newStudioForTest(t, "", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		require.True(t, ctxkey.NoContentPersistence(r.Context()))
		require.Equal(t, "/v1/chat/completions", r.URL.Path)
		require.Empty(t, r.URL.RawQuery)
		require.NotContains(t, r.Header.Get("Authorization"), "panel-jwt")
		body, _ := io.ReadAll(r.Body)
		require.Contains(t, string(body), "gpt-4")
		require.NotContains(t, string(body), `"tools"`)
		_ = json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"finish_reason": "stop", "message": map[string]any{"content": plan}}}})
	}))
	r := productionRouter(h, h.VideoPlan)
	input := map[string]any{"model_id": studioModelID(1, "gpt-4"), "kind": "drama", "prompt": "story"}
	w := workflowRequest(t, r, input)
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), "wide")
	require.True(t, strings.HasPrefix(w.Header().Get("X-Studio-Usage"), "client:"))
	for _, kind := range []string{"narration", "ad"} {
		input["kind"] = kind
		require.Equal(t, 200, workflowRequest(t, r, input).Code)
	}
	originalPlan := plan
	plan = strings.Replace(plan, `"episodes":[`, `"episodes":[{"title":"II","shots":[{"prompt":"more","speech":"","seconds":5,"assets":[]}]},`, 1)
	require.Equal(t, 502, workflowRequest(t, r, input).Code)
	plan = originalPlan
	input["kind"] = "script-tool"
	require.Equal(t, 400, workflowRequest(t, r, input).Code)
	input["kind"] = "drama"
	original := plan
	for _, bad := range []string{strings.Replace(original, `["A"]`, `["missing"]`, 1), strings.Replace(original, `"seconds":6`, `"seconds":99`, 1), `{"episodes":[],"assets":[]}`, strings.Replace(original, "wide", " ", 1)} {
		plan = bad
		require.Equal(t, 502, workflowRequest(t, r, input).Code)
	}
	users.user.AllowedGroups = nil
	require.Equal(t, 403, workflowRequest(t, r, input).Code)
	require.Equal(t, 8, calls)
}

func TestVideoProductionSpeech(t *testing.T) {
	calls := 0
	h, _, groups := newVideoStudioForTest(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		require.Equal(t, "/v1/tts", r.URL.Path)
		require.True(t, ctxkey.NoContentPersistence(r.Context()))
		var body map[string]string
		require.NoError(t, json.NewDecoder(r.Body).Decode(&body))
		require.Equal(t, map[string]string{"text": "Hello", "voice_id": "eve", "language": "zh"}, body)
		w.Header().Set("X-Request-ID", "32f045de-4e8f-46a1-a858-bab8115252b0")
		w.Header().Set("Content-Type", "audio/mpeg")
		_, _ = io.WriteString(w, "ID3fixture")
	}))
	price := 10.0
	groups.groups[0].AudioTTSPricePerMillionChars = &price
	r := productionRouter(h, h.VideoSpeech)
	input := map[string]any{"group_id": 1, "text": "Hello", "voice": "eve"}
	w := workflowRequest(t, r, input)
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Equal(t, "grok_audio:32f045de-4e8f-46a1-a858-bab8115252b0", w.Header().Get("X-Studio-Usage"))
	require.Equal(t, "ID3fixture", w.Body.String())
	require.Equal(t, "no-store", w.Header().Get("Cache-Control"))
	input["voice"] = "unknown"
	require.Equal(t, 400, workflowRequest(t, r, input).Code)
	input["voice"] = "eve"
	groups.groups[0].AudioTTSPricePerMillionChars = nil
	require.Equal(t, 403, workflowRequest(t, r, input).Code)
	groups.groups[0].AudioTTSPricePerMillionChars = &price
	groups.groups[0].AllowImageGeneration = false
	require.Equal(t, 403, workflowRequest(t, r, input).Code)
	require.Equal(t, 1, calls)
}

func TestVideoProductionFrameUsesPrivateImageFlowAndUniqueCorrelation(t *testing.T) {
	var ids []string
	h, users, _, _ := newStudioForTest(t, "", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.True(t, ctxkey.NoContentPersistence(r.Context()))
		require.Equal(t, "/v1/images/generations", r.URL.Path)
		id, _ := r.Context().Value(ctxkey.ClientRequestID).(string)
		require.NotEmpty(t, id)
		ids = append(ids, id)
		_, _ = io.WriteString(w, `{"data":[{"b64_json":"`+testStudioPNGData+`"}]}`)
	}))
	r := productionRouter(h, h.VideoFrame)
	in := map[string]any{"model_id": studioModelID(1, "gpt-image-2"), "prompt": "a cat"}
	for i := 0; i < 2; i++ {
		w := workflowRequest(t, r, in)
		require.Equal(t, 200, w.Code)
		require.Equal(t, "client:"+ids[i], w.Header().Get("X-Studio-Usage"))
	}
	require.NotEqual(t, ids[0], ids[1])
	users.user.AllowedGroups = nil
	require.Equal(t, 403, workflowRequest(t, r, in).Code)
	require.Len(t, ids, 2)
}

func TestVideoProductionRequiresImagesWithoutBreakingQuickVideo(t *testing.T) {
	for _, mode := range []string{"frames", "reference"} {
		var req videoStudioRequest
		require.NoError(t, json.Unmarshal([]byte(`{"production":true,"mode":"`+mode+`","prompt":"sea","seconds":6,"resolution":"720","size":"auto"}`), &req))
		caps := videoStudioCaps{Standard: videoStudioLimits{720, 15}, Reference: videoStudioLimits{720, 10}, MaxFrames: 1, MaxReferences: 3}
		_, err := buildVideoStudioPayload("grok-imagine-video", "grok", caps, req)
		require.Error(t, err)
		req.References = []string{testStudioPNG}
		payload, err := buildVideoStudioPayload("grok-imagine-video", "grok", caps, req)
		require.NoError(t, err)
		require.NotContains(t, string(payload), `"production"`)
		quick := videoStudioRequest{Mode: mode, Prompt: "sea", Seconds: 6, Resolution: "720", Size: "auto"}
		_, err = buildVideoStudioPayload("grok-imagine-video", "grok", caps, quick)
		require.NoError(t, err)
	}
}
