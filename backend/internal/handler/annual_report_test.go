package handler

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestAnnualReportRequiresSubject(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/usage/annual-report/status?user_id=123", nil)
	(&UsageHandler{}).AnnualReport(c)
	require.Equal(t, http.StatusUnauthorized, recorder.Code)
	require.Equal(t, "private, no-store", recorder.Header().Get("Cache-Control"))
}
