package dto

import (
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestGroupTokenQuotaVisibleToAdminAndSubscriber(t *testing.T) {
	group := &service.Group{TokenQuota: service.TokenQuotaConfig{Enabled: true, TotalTokens: 100000000, BaseModel: "gemini-pro", ModelMultipliers: map[string]float64{"gemini-pro": 1, "gemini-flash": 4}}}
	require.Equal(t, group.TokenQuota, GroupFromService(group).TokenQuota)
	require.Equal(t, group.TokenQuota, GroupFromServiceAdmin(group).TokenQuota)
}
