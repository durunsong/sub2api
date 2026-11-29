//go:build unit

package service

import (
	"github.com/stretchr/testify/require"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestVideoPublicMessageRedactsOnlySensitiveDetails(t *testing.T) {
	raw := []byte(`{"msg":"模型未生成媒体，请确认方案","error":{"message":"请重试 https://provider.example/help?key=secret，稍后再试 api.provider.example:8080 8.8.8.8:80 Bearer abc123 api_key=key123 password=pass123"},"last_error":"模型未生成媒体，请确认方案","prompt":"not a message"}`)
	got := VideoPublicMessage(raw)
	require.Contains(t, got, "请确认方案")
	require.Contains(t, got, "稍后再试")
	require.Equal(t, 1, strings.Count(got, "请确认方案"))
	for _, secret := range []string{"provider.example", "8.8.8.8", "abc123", "key123", "pass123", "not a message"} {
		require.NotContains(t, got, secret)
	}
	require.Equal(t, "duration invalid", VideoPublicMessage([]byte(`{"detail":[{"loc":["body","duration"],"msg":"duration invalid","input":"not a message"}]}`)))
	require.Empty(t, VideoPublicMessage([]byte(`<html>private diagnostic</html>`)))
	require.Empty(t, VideoPublicMessage([]byte(`{"error":{"url":"https://secret","code":123}}`)))
	require.True(t, utf8.ValidString(VideoPublicMessage([]byte(`{"msg":"`+strings.Repeat("中", 20000)+`"}`))))
	require.LessOrEqual(t, len([]rune(VideoPublicMessage([]byte(`{"msg":"`+strings.Repeat("中", 20000)+`"}`)))), 16385)
}
