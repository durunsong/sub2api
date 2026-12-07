package repository

import (
	"github.com/stretchr/testify/require"
	"testing"
)

func TestUserUsageSortPreservesKiro(t *testing.T) {
	for _, period := range []string{"today", "total"} {
		platform, metric, ok := parseUserUsageSort("usage_kiro_" + period)
		require.True(t, ok, "Kiro usage sorting must use the global query")
		require.Equal(t, "kiro", platform)
		require.Equal(t, period, metric)
	}
	_, _, ok := parseUserUsageSort("usage_untrusted_today")
	require.False(t, ok)
}
