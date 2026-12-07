package service

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestGeminiResponsesPrivateState(t *testing.T) {
	for _, remote := range []bool{false, true} {
		name := "local"
		if remote {
			name = "redis-capability"
		}
		t.Run(name, func(t *testing.T) {
			cache := &geminiResponsesStateMemoryCache{}
			var gatewayCache GatewayCache
			if remote {
				gatewayCache = cache
			}
			s := newGemini5MDTestService(nil, gatewayCache)
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Set("api_key", &APIKey{ID: 2, UserID: 1})
			public := context.Background()
			private := ctxkey.WithNoContentPersistence(public)
			items := []json.RawMessage{json.RawMessage(`{"type":"message","role":"user","content":"private creation"}`)}
			s.saveGeminiResponsesState(public, c, "public-response", items, nil)
			_, err := s.loadGeminiResponsesState(public, c, "public-response")
			require.NoError(t, err)
			for _, body := range []string{`{"input":"private creation"}`, `{"input":"private creation","store":true}`} {
				_, _, store, _, err := s.resolveGeminiResponsesPreviousHistory(private, c, []byte(body))
				require.NoError(t, err)
				require.False(t, store, "privacy marker must override request store setting")
			}
			s.saveGeminiResponsesState(private, c, "private-response", items, nil)
			_, err = s.loadGeminiResponsesState(public, c, "private-response")
			require.ErrorIs(t, err, ErrGeminiResponsesStateNotFound)
			beforeReads := cache.getCalls
			_, err = s.loadGeminiResponsesState(private, c, "public-response")
			require.ErrorIs(t, err, ErrGeminiResponsesStateNotFound)
			require.Equal(t, beforeReads, cache.getCalls, "private requests cannot access shared history")
			if remote {
				require.Equal(t, 1, cache.setCalls)
			}
		})
	}
}
