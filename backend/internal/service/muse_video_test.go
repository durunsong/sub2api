//go:build unit

package service

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func museVideoTestAccount() *Account {
	return &Account{ID: 19, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{
		"api_key": "muse-secret", "base_url": "https://muse.example/v1",
		"model_mapping": map[string]any{"muse-video": "muse-video"},
	}}
}

func TestMuseVideoRequestValidationAndCapability(t *testing.T) {
	account := museVideoTestAccount()
	require.True(t, account.SupportsOpenAIEndpointCapability(OpenAIEndpointCapabilityMuseVideo))
	delete(account.Credentials, "model_mapping")
	require.False(t, account.SupportsOpenAIEndpointCapability(OpenAIEndpointCapabilityMuseVideo))
	for _, raw := range []string{`{}`, `{"model":"muse-video","prompt":"x","last_frame":{"url":"https://x"}}`, `{"model":"muse-video","prompt":"x","images":[{"url":""}]}`, `{"model":"muse-video","prompt":"x","videos":["https://x"]}`, `{"model":"muse-video","prompt":"x","duration":30,"resolution":"720p"}`} {
		_, err := ParseMuseVideoRequest([]byte(raw))
		require.Error(t, err, raw)
	}
	account.Credentials["model_mapping"] = map[string]any{"public-muse-video": "muse-video"}
	require.True(t, account.SupportsOpenAIEndpointCapability(OpenAIEndpointCapabilityMuseVideo))
	_, err := ParseMuseVideoRequest([]byte(`{"model":"public-muse-video","prompt":"waves","duration":6,"resolution":"720p"}`))
	require.NoError(t, err)
	info, err := ParseMuseVideoRequest([]byte(`{"model":"muse-video","prompt":"waves","duration":6,"resolution":"720p","aspect_ratio":"9:16","images":[{"url":"https://example.com/a.png"},{"url":"https://example.com/b.png"}]}`))
	require.NoError(t, err)
	require.Equal(t, []string{"https://example.com/a.png", "https://example.com/b.png"}, info.InputImageURLs)
	require.Equal(t, 6, info.DurationSeconds)
	require.Contains(t, string(info.ModerationBody()), "https://example.com/b.png")
}

func TestMuseImageReferenceValidation(t *testing.T) {
	for _, value := range []string{"aW1hZ2U=", "data:image/png;base64,%%%", "data:text/plain;base64,YQ==", "https:///missing-host", "ftp://example.com/x.png", "HTTP://example.com/x.png"} {
		require.Error(t, ValidateMuseImageReference(value), value)
	}
	for _, value := range []string{"https://example.com/x.png", "data:image/png;base64,YQ=="} {
		require.NoError(t, ValidateMuseImageReference(value), value)
	}
	_, err := ParseMuseVideoRequest([]byte(`{"model":"muse-video","prompt":"waves","duration":6,"resolution":"720p","images":[{"url":"aW1hZ2U="}]}`))
	require.Error(t, err)
}

func TestMuseVideoForwardCreateAndStatus(t *testing.T) {
	upstream := &grokMediaContentUpstreamStub{response: grokMediaContentStatusResponse(`{"id":"task_123","status":"queued"}`)}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, w := grokMediaContentTestContext(http.MethodPost, "/v1/videos", nil)
	result, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointCreate, "", []byte(`{"model":"muse-video","prompt":"waves","duration":6,"resolution":"720p","images":[{"url":"https://example.com/a.png"}]}`))
	require.NoError(t, err)
	require.Equal(t, "muse_task_123", result.ResponseID)
	require.Equal(t, "https://muse.example/v1/videos", upstream.request.URL.String())
	require.Equal(t, "Bearer muse-secret", upstream.request.Header.Get("Authorization"))
	forwarded, err := io.ReadAll(upstream.request.Body)
	require.NoError(t, err)
	require.Equal(t, "https://example.com/a.png", gjson.GetBytes(forwarded, "images.0.url").String())
	require.Equal(t, "muse_task_123", gjson.Get(w.Body.String(), "id").String())

	upstream = &grokMediaContentUpstreamStub{response: grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","prompt":"private","result":{"url":"/v1/media/video.mp4","filename":"secret.mp4"}}`)}
	svc = &OpenAIGatewayService{httpUpstream: upstream}
	c, w = grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123", nil)
	result, err = svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointStatus, "muse_task_123", nil)
	require.NoError(t, err)
	require.Equal(t, 1, result.VideoCount)
	require.Equal(t, "muse_task_123", gjson.Get(w.Body.String(), "id").String())
	require.Equal(t, "/v1/videos/muse_task_123/content", gjson.Get(w.Body.String(), "result.url").String())
	require.False(t, strings.Contains(w.Body.String(), "private"))
	require.False(t, strings.Contains(w.Body.String(), "filename"))
	require.Equal(t, "/v1/videos/task_123", upstream.request.URL.Path)
}

func TestMuseVideoForwardInProgress(t *testing.T) {
	// The deployed provider uses in_progress, unlike the reference's processing.
	upstream := &grokMediaContentUpstreamStub{response: grokMediaContentStatusResponse(`{"id":"task_123","status":"in_progress","progress":15,"result":null,"error":null,"prompt":"private"}`)}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, w := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123", nil)
	result, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointStatus, "muse_task_123", nil)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "processing", gjson.Get(w.Body.String(), "status").String())
	require.Zero(t, result.VideoCount, "an unfinished video must not be billed")
	require.False(t, gjson.Get(w.Body.String(), "url").Exists())
	require.NotContains(t, w.Body.String(), "private")
}

func TestMuseVideoRejectsUnsafeContentURL(t *testing.T) {
	for _, raw := range []string{
		"http://127.0.0.1/v1/media/x.mp4", "http://[::1]/v1/media/x.mp4", "http://10.0.0.8/v1/media/x.mp4",
		"http://169.254.169.254/v1/media/x.mp4", "http://localhost/v1/media/x.mp4", "http://0.0.0.0/v1/media/x.mp4",
		"ftp://media.example/v1/media/x.mp4", "https://user:secret@media.example/v1/media/x.mp4", "https://media.example:99999/v1/media/x.mp4",
		"/v1/media/../secret", "//evil.example/v1/media/x.mp4", "/v1/media/%2e%2e", "/v1/media/a/b.mp4", "/v1/media/x.mp4?token=secret", "/v1/media/x.mp4?", "/v1/media/x.mp4#fragment",
	} {
		_, err := museVideoContentURL("https://muse.example/v1", raw)
		require.Error(t, err, raw)
	}
	url, err := museVideoContentURL("https://muse.example/v1", "/v1/media/video.mp4")
	require.NoError(t, err)
	require.Equal(t, "https://muse.example/v1/media/video.mp4", url)
}

func TestMuseVideoRejectsUntrustedMediaDestinations(t *testing.T) {
	for _, host := range []string{
		"other.example", "100.64.0.1", "192.0.0.8", "192.0.2.1", "192.88.99.1",
		"198.18.0.1", "198.51.100.1", "203.0.113.1", "240.0.0.1",
		"[::ffff:100.64.0.1]", "[2001:db8::1]", "[2002:7f00:1::1]", "[2001::1]",
	} {
		t.Run(host, func(t *testing.T) {
			_, err := museVideoContentURL("https://muse.example/v1", "http://"+host+"/v1/media/video.mp4")
			require.Error(t, err)
		})
	}
	_, err := museVideoContentURL("http://100.64.0.1/v1", "/v1/media/video.mp4")
	require.Error(t, err, "same-origin IPs must also be public")
	for _, raw := range []string{"https://muse.example/v1/media/video.mp4", "http://8.8.8.8:18610/v1/media/video.mp4", "https://[2606:4700:4700::1111]/v1/media/video.mp4"} {
		got, err := museVideoContentURL("https://muse.example/v1", raw)
		require.NoError(t, err)
		require.Equal(t, raw, got)
	}
}

func TestMuseVideoRejectsRedirectAndOversizeBeforeReading(t *testing.T) {
	for _, status := range []int{http.StatusFound, http.StatusOK} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			read := false
			upstream := &grokMediaContentUpstreamStub{responses: []*http.Response{
				grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"/v1/media/video.mp4"}}`),
				{StatusCode: status, Header: http.Header{"Location": []string{"http://127.0.0.1/secret"}}, ContentLength: museVideoContentMaxBytes + 1, Body: io.NopCloser(museVideoReaderFunc(func([]byte) (int, error) { read = true; return 0, io.EOF }))},
			}}
			svc := &OpenAIGatewayService{httpUpstream: upstream}
			c, w := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123/content", nil)
			_, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointContent, "muse_task_123", nil)
			require.Error(t, err)
			require.False(t, read)
			require.Empty(t, w.Body.String())
			require.Len(t, upstream.requests, 2)
		})
	}
}

func TestMuseVideoStatusRejectsOtherTask(t *testing.T) {
	_, _, _, err := museVideoStatus([]byte(`{"id":"task_other","status":"completed","result":{"url":"/v1/media/video.mp4"}}`), "muse_task_123", "/v1/videos/muse_task_123/content")
	require.Error(t, err)
}

func TestMuseVideoContentKeepsCredentialFromPublicMedia(t *testing.T) {
	upstream := &grokMediaContentUpstreamStub{responses: []*http.Response{
		grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"/v1/media/video.mp4"}}`),
		{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"video/mp4"}}, Body: io.NopCloser(strings.NewReader("video")), ContentLength: -1},
	}}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, w := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123/content", nil)
	result, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointContent, "muse_task_123", nil)
	require.NoError(t, err)
	require.Equal(t, "video", w.Body.String())
	require.Equal(t, 1, result.VideoCount)
	require.Equal(t, "Bearer muse-secret", upstream.requests[0].Header.Get("Authorization"))
	require.Empty(t, upstream.requests[1].Header.Get("Authorization"))
	require.Equal(t, "https://muse.example/v1/media/video.mp4", upstream.requests[1].URL.String())
}

func TestMuseVideoAcceptsIndependentPublicMediaOrigin(t *testing.T) {
	const mediaURL = "http://8.8.8.8:18610/v1/media/video.mp4"
	upstream := &grokMediaContentUpstreamStub{responses: []*http.Response{
		grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"` + mediaURL + `"}}`),
		{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"video/mp4"}}, Body: io.NopCloser(strings.NewReader("video")), ContentLength: 5},
	}}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, w := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123/content", nil)
	result, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointContent, "muse_task_123", nil)
	require.NoError(t, err)
	require.Equal(t, 1, result.VideoCount)
	require.Equal(t, "video", w.Body.String())
	require.Len(t, upstream.requests, 2)
	mediaRequest := upstream.requests[1]
	require.Equal(t, mediaURL, mediaRequest.URL.String())
	require.Empty(t, mediaRequest.Header.Get("Authorization"))
	require.Empty(t, mediaRequest.Header.Get("Cookie"))
	require.True(t, HTTPUpstreamPublicHostsOnly(mediaRequest.Context()))
	require.True(t, HTTPUpstreamRedirectsDisabled(mediaRequest.Context()))
}

type museVideoReaderFunc func([]byte) (int, error)

func (f museVideoReaderFunc) Read(p []byte) (int, error) { return f(p) }

func TestMuseVideoStreamsBeforeUpstreamFinishes(t *testing.T) {
	c, w := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123/content", nil)
	reads, streamed := 0, false
	body := museVideoReaderFunc(func(p []byte) (int, error) {
		reads++
		if reads == 1 {
			return copy(p, "abc"), nil
		}
		streamed = w.Body.String() == "abc"
		return copy(p, "def"), io.EOF
	})
	upstream := &grokMediaContentUpstreamStub{responses: []*http.Response{
		grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"/v1/media/video.mp4"}}`),
		{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"video/mp4"}}, Body: io.NopCloser(body), ContentLength: 6},
	}}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	_, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointContent, "muse_task_123", nil)
	require.NoError(t, err)
	require.True(t, streamed, "first bytes must be written before reading the rest of the video")
	require.Equal(t, "abcdef", w.Body.String())
}

func TestMuseVideoInterruptedDirectDownloadAbortsResponse(t *testing.T) {
	body := io.MultiReader(strings.NewReader("partial"), museVideoReaderFunc(func([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }))
	upstream := &grokMediaContentUpstreamStub{responses: []*http.Response{
		grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"/v1/media/video.mp4"}}`),
		{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"video/mp4"}}, Body: io.NopCloser(body), ContentLength: -1},
	}}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, _ := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123/content", nil)
	require.PanicsWithValue(t, http.ErrAbortHandler, func() {
		_, _ = svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointContent, "muse_task_123", nil)
	})
}

func TestMuseVideoMediaHonorsEnabledOutboundAllowlist(t *testing.T) {
	upstream := &grokMediaContentUpstreamStub{response: grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"https://8.8.8.8/v1/media/video.mp4"}}`)}
	svc := &OpenAIGatewayService{httpUpstream: upstream, cfg: &config.Config{Security: config.SecurityConfig{URLAllowlist: config.URLAllowlistConfig{Enabled: true, UpstreamHosts: []string{"muse.example"}}}}}
	c, _ := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123", nil)
	_, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointStatus, "muse_task_123", nil)
	require.Error(t, err)
	require.Len(t, upstream.requests, 1)
}

type museVideoCountingWriter struct {
	header http.Header
	bytes  int64
}

func (w *museVideoCountingWriter) Header() http.Header { return w.header }
func (w *museVideoCountingWriter) WriteHeader(int)     {}
func (w *museVideoCountingWriter) Write(p []byte) (int, error) {
	w.bytes += int64(len(p))
	return len(p), nil
}

func TestMuseVideoUnknownLengthLimitWithoutBuffering(t *testing.T) {
	var read int64
	body := museVideoReaderFunc(func(p []byte) (int, error) {
		n := int(min(int64(len(p)), museVideoContentMaxBytes+1-read))
		read += int64(n)
		if n == 0 {
			return 0, io.EOF
		}
		return n, nil
	})
	upstream := &grokMediaContentUpstreamStub{responses: []*http.Response{
		grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"/v1/media/video.mp4"}}`),
		{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": []string{"video/mp4"}}, Body: io.NopCloser(body), ContentLength: -1},
	}}
	w := &museVideoCountingWriter{header: make(http.Header)}
	c, _ := gin.CreateTestContext(w)
	c.Request, _ = http.NewRequestWithContext(ctxkey.WithNoContentPersistence(context.Background()), http.MethodGet, "/v1/videos/muse_task_123/content", nil)
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	_, err := svc.ForwardMuseVideo(c.Request.Context(), c, museVideoTestAccount(), MuseVideoEndpointContent, "muse_task_123", nil)
	var tooLarge *http.MaxBytesError
	require.ErrorAs(t, err, &tooLarge)
	require.Equal(t, int64(museVideoContentMaxBytes), w.bytes)
	require.Equal(t, int64(museVideoContentMaxBytes+1), read)
	require.Equal(t, "true", w.header.Get("X-Sub2API-Content-Read-Error"))
}

func TestMuseVideoPreservesFailureMessageWithoutProviderSecrets(t *testing.T) {
	upstream := &grokMediaContentUpstreamStub{response: grokMediaContentStatusResponse(`{"id":"task_123","status":"failed","error":"模型未生成媒体，仅返回文本: 请确认这个方案 https://muse.example/help?token=secret muse-secret","msg":"稍后重试","prompt":"DO NOT ECHO","account":"private"}`)}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, w := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123", nil)
	result, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointStatus, "muse_task_123", nil)
	require.NoError(t, err)
	require.Zero(t, result.VideoCount)
	message := gjson.Get(w.Body.String(), "message").String()
	require.Contains(t, message, "请确认这个方案")
	require.Contains(t, message, "稍后重试")
	for _, secret := range []string{"https://", "muse.example", "muse-secret", "token=secret", "DO NOT ECHO", "private"} {
		require.NotContains(t, w.Body.String(), secret)
	}
}

func TestMuseVideoHTTP200ErrorEnvelopePreservesMessage(t *testing.T) {
	upstream := &grokMediaContentUpstreamStub{response: grokMediaContentStatusResponse(`{"msg":"当前任务需要确认，没有创建新任务"}`)}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, _ := grokMediaContentTestContext(http.MethodPost, "/v1/videos", nil)
	_, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointCreate, "", []byte(`{"model":"muse-video","prompt":"waves","duration":4,"resolution":"720p"}`))
	var upstreamErr *VideoUpstreamError
	require.ErrorAs(t, err, &upstreamErr)
	require.Contains(t, upstreamErr.Message, "没有创建新任务")
	require.NotContains(t, err.Error(), "没有创建新任务", "Error() must remain safe to log")
}
func TestMuseVideoDownloadErrorPreservesMessage(t *testing.T) {
	upstream := &grokMediaContentUpstreamStub{responses: []*http.Response{
		grokMediaContentStatusResponse(`{"id":"task_123","status":"completed","result":{"url":"/v1/media/video.mp4"}}`),
		{StatusCode: 503, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(`{"msg":"媒体暂不可用 https://muse.example/help"}`))},
	}}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, _ := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123/content", nil)
	_, err := svc.ForwardMuseVideo(context.Background(), c, museVideoTestAccount(), MuseVideoEndpointContent, "muse_task_123", nil)
	var upstreamErr *VideoUpstreamError
	require.ErrorAs(t, err, &upstreamErr)
	require.Contains(t, upstreamErr.Message, "媒体暂不可用")
	require.NotContains(t, upstreamErr.Message, "muse.example")
}

func TestMuseVideoRedactsCustomHeaderCredentialEcho(t *testing.T) {
	account := museVideoTestAccount()
	account.Credentials[credKeyHeaderOverrideEnabled] = true
	account.Credentials[credKeyHeaderOverrides] = map[string]any{"x-gateway-pass": "opaque-credential"}
	upstream := &grokMediaContentUpstreamStub{response: grokMediaContentStatusResponse(`{"id":"task_123","status":"failed","msg":"请重试 opaque-credential"}`)}
	svc := &OpenAIGatewayService{httpUpstream: upstream}
	c, w := grokMediaContentTestContext(http.MethodGet, "/v1/videos/muse_task_123", nil)
	_, err := svc.ForwardMuseVideo(context.Background(), c, account, MuseVideoEndpointStatus, "muse_task_123", nil)
	require.NoError(t, err)
	require.Equal(t, "opaque-credential", getHeaderRaw(upstream.request.Header, "x-gateway-pass"))
	require.Contains(t, w.Body.String(), "请重试")
	require.NotContains(t, w.Body.String(), "opaque-credential")
}
