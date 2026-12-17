package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestResolveBalanceTransition_UsesActualSettlement(t *testing.T) {
	before, after := 1.0, 0.0
	p := &postUsageBillingParams{User: &User{Balance: 100}, Cost: &CostBreakdown{ActualCost: 3}}
	result := &UsageBillingApplyResult{OldBalance: &before, NewBalance: &after, BalanceCharged: 1, BalanceAbsorbed: 2}
	oldBalance, newBalance := resolveBalanceTransition(p, result)
	require.Equal(t, 1.0, oldBalance, "notification must not invent a $3 starting balance")
	require.Equal(t, 0.0, newBalance)
	require.False(t, crossedDownward(oldBalance, newBalance, 2), "a user already below the threshold must not get a second alert")
}

func TestResolveBalanceCharge_RoundedZeroCost(t *testing.T) {
	p := &postUsageBillingParams{Cost: &CostBreakdown{ActualCost: 0.000000004}}
	cmd := &UsageBillingCommand{BalanceCost: p.Cost.ActualCost}
	cmd.Normalize()
	require.Zero(t, cmd.BalanceCost)
	// No wallet update means the repository returns no balance snapshot.
	result := &UsageBillingApplyResult{Applied: true}
	require.Zero(t, resolveBalanceCharge(p, result), "cache and notifications must not deduct a cost rounded to zero")
	p.User = &User{Balance: 10}
	before, after := resolveBalanceTransition(p, result)
	require.Equal(t, before, after)
}

func TestResolveBalanceTransition_LegacySnapshotRespectsFloor(t *testing.T) {
	for _, balance := range []float64{1, 0, -2} {
		p := &postUsageBillingParams{User: &User{Balance: balance}, Cost: &CostBreakdown{ActualCost: 3}}
		before, after := resolveBalanceTransition(p, nil)
		require.Equal(t, balance, before)
		require.Equal(t, min(balance, 0), after)
	}
}

func TestBalanceNotificationAmounts_KeepActualCostSeparate(t *testing.T) {
	for _, tc := range []struct {
		name                             string
		before, after, charged, absorbed float64
	}{
		{"partial charge", 1, 0, 1, 2},
		{"already exhausted", 0, 0, 0, 3},
		{"historical debt", -2, -2, 0, 3},
		{"fully paid", 5, 2, 3, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := &postUsageBillingParams{User: &User{Balance: 100}, Cost: &CostBreakdown{ActualCost: 3}}
			result := &UsageBillingApplyResult{OldBalance: &tc.before, NewBalance: &tc.after, BalanceCharged: tc.charged, BalanceAbsorbed: tc.absorbed}
			require.Equal(t, tc.charged, resolveBalanceCharge(p, result))
			oldBalance, newBalance := resolveBalanceTransition(p, result)
			require.Equal(t, tc.before, oldBalance)
			require.Equal(t, tc.after, newBalance)
			require.Equal(t, 3.0, p.Cost.ActualCost, "usage and quota accounting must retain the full cost")
		})
	}
}
