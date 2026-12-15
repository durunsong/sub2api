//go:build unit

package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestGroupDisplayMultiplier(t *testing.T) {
	ctx := context.Background()
	repo := &groupRepoStubForAdmin{}
	svc := &adminServiceImpl{groupRepo: repo}
	input := CreateGroupInput{Name: "test", Platform: PlatformAnthropic, RateMultiplier: 2}
	_, err := svc.CreateGroup(ctx, &input)
	require.NoError(t, err)
	require.Zero(t, repo.created.DisplayMultiplier)
	input.DisplayMultiplier = 1.2345
	_, err = svc.CreateGroup(ctx, &input)
	require.NoError(t, err)
	require.Equal(t, 1.2345, repo.created.DisplayMultiplier)
	repo.getByID = repo.created
	_, err = svc.UpdateGroup(ctx, 1, &UpdateGroupInput{Name: "changed"})
	require.NoError(t, err)
	require.Equal(t, 1.2345, repo.updated.DisplayMultiplier)
	for _, value := range []float64{0.25, 0} {
		_, err = svc.UpdateGroup(ctx, 1, &UpdateGroupInput{DisplayMultiplier: &value})
		require.NoError(t, err)
		require.Equal(t, value, repo.updated.DisplayMultiplier)
		require.Equal(t, 2.0, repo.updated.RateMultiplier)
	}
	for _, value := range []float64{-1, 0.00001, 1000000} {
		input.DisplayMultiplier = value
		_, err = svc.CreateGroup(ctx, &input)
		require.Error(t, err)
		_, err = svc.UpdateGroup(ctx, 1, &UpdateGroupInput{DisplayMultiplier: &value})
		require.Error(t, err)
	}
}
