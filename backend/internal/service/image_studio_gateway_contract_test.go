//go:build unit

package service

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestImageStudio879AliasUsesTargetCapability(t *testing.T) {
	body := []byte(`{"model":"Nano Banana","prompt":"a cup","quality":"high"}`)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/images/generations", nil).WithContext(WithImageStudioModel(context.Background(), "Nano Banana", "gpt-image-2"))
	req, err := (&OpenAIGatewayService{}).ParseOpenAIImagesRequest(c, body)
	require.NoError(t, err)
	require.Equal(t, OpenAIImagesCapabilityNative, req.RequiredCapabilityForModel(req.Model))
}
func TestOpenAIImages879ChannelAliasParsing(t *testing.T) {
	gid := int64(10)
	ch := Channel{ID: 1, Status: StatusActive, GroupIDs: []int64{gid}, ModelMapping: map[string]map[string]string{PlatformOpenAI: {"studio-mj": "Midjourney V7"}}}
	s := OpenAIGatewayService{channelService: newTestChannelService(makeStandardRepo(ch, map[int64]string{gid: PlatformOpenAI}))}
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/v1/images/generations", nil)
	c.Set("api_key", &APIKey{GroupID: &gid})
	req, err := s.ParseOpenAIImagesRequest(c, []byte(`{"model":"studio-mj","prompt":"cup"}`))
	require.NoError(t, err)
	require.Equal(t, "studio-mj", req.Model)
	require.Equal(t, OpenAIImagesCapabilityAPIKey, req.RequiredCapability)
}
func TestOpenAIImages879EmptyResponseNotBillable(t *testing.T) {
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest("POST", "/v1/images/generations", nil)
	body := []byte(`{"model":"Nano Banana","prompt":"cup"}`)
	svc := OpenAIGatewayService{cfg: &config.Config{}, httpUpstream: &httpUpstreamRecorder{resp: &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(`{"data":[]}`))}}}
	req, err := svc.ParseOpenAIImagesRequest(c, body)
	require.NoError(t, err)
	result, err := svc.ForwardImages(c.Request.Context(), c, &Account{Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Credentials: map[string]any{"api_key": "fixture", "base_url": "https://gateway.example"}}, body, req, "")
	require.Error(t, err)
	require.Nil(t, result)
	require.False(t, c.Writer.Written())
	var retry *UpstreamFailoverError
	require.NotErrorAs(t, err, &retry)
}
