package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap/zapcore"
)

func TestEphemeralOpsMiddlewareDoesNotCaptureImageResponse(t *testing.T) {
	router := gin.New()
	router.Use(OpsErrorLoggerMiddleware(nil))
	router.POST("/v1/images/generations", func(c *gin.Context) {
		_, capture := c.Writer.(*opsCaptureWriter)
		require.False(t, capture)
		require.False(t, requestLogger(c, "image-studio").Core().Enabled(zapcore.ErrorLevel))
		c.JSON(http.StatusBadGateway, gin.H{"error": "private upstream echo"})
	})
	request := httptest.NewRequest(http.MethodPost, "/v1/images/generations", nil).WithContext(ctxkey.WithNoContentPersistence(context.Background()))
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	require.Equal(t, http.StatusBadGateway, response.Code)
}

func TestEphemeralOpsMiddlewareHonorsPrivacySetByMediaHandler(t *testing.T) {
	router := gin.New()
	router.Use(OpsErrorLoggerMiddleware(nil))
	router.GET("/v1/videos/task", func(c *gin.Context) {
		c.Request = c.Request.WithContext(ctxkey.WithNoContentPersistence(c.Request.Context()))
		c.JSON(http.StatusBadGateway, gin.H{"error": "private upstream echo"})
		captured, ok := c.Writer.(*opsCaptureWriter)
		require.True(t, ok)
		require.Empty(t, captured.capturedBytes(), "late media routing must disable content capture")
	})
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/v1/videos/task", nil))
	require.Contains(t, recorder.Body.String(), "private upstream echo")
}
