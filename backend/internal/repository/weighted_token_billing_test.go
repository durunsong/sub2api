//go:build unit

package repository

import (
	"context"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestWeightedTokenSingleAndBatchDebitWithRawStats(t *testing.T) {
	for _, batch := range []bool{false, true} {
		t.Run(map[bool]string{true: "batch", false: "single"}[batch], func(t *testing.T) {
			db, mock, err := sqlmock.New()
			require.NoError(t, err)
			defer db.Close()
			mock.ExpectBegin()
			tx, err := db.BeginTx(context.Background(), nil)
			require.NoError(t, err)
			defer tx.Rollback()
			id := int64(7)
			cmd := &service.UsageBillingCommand{SubscriptionID: &id, InputTokens: 1, CacheCreationTokens: 1, CacheReadTokens: 1, OutputTokens: 1, SubscriptionTokens: .33333334}
			mock.ExpectExec(`token_quota_used = LEAST\(us.token_quota_total, us.token_quota_used \+ \$4\)`).WithArgs(0.0, int64(4), id, .33333334).WillReturnResult(sqlmock.NewResult(0, 1))
			if batch {
				err = applyUsageBillingBatchSubscriptions(context.Background(), tx, []*service.UsageBillingCommand{cmd, cmd}, []bool{true, false})
			} else {
				err = (&usageBillingRepository{}).applyUsageBillingEffects(context.Background(), tx, cmd, &service.UsageBillingApplyResult{})
			}
			require.NoError(t, err)
			require.NoError(t, mock.ExpectationsWereMet())
		})
	}
}
