package service

import (
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestUpstreamUsageWindow(t *testing.T) {
	loc, e := time.LoadLocation("America/New_York")
	require.NoError(t, e)
	for _, d := range []int{1, 7, 14, 30} {
		start, end := UpstreamWindow(time.Date(2026, 3, 8, 14, 0, 0, 0, loc), d)
		require.Equal(t, start.AddDate(0, 0, d), end)
		require.Equal(t, 0, start.Hour())
		require.EqualValues(t, d*24-1, end.Sub(start).Hours())
	}
}
