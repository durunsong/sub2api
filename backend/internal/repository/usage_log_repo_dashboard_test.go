package repository

import (
	"context"
	"regexp"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestUsageLogRepository_FillDashboardEntityStats_UsesLocalDayHalfOpenRange(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer db.Close()

	repo := newUsageLogRepositoryWithSQL(nil, db)
	todayStart := time.Date(2026, 12, 19, 0, 0, 0, 0, time.FixedZone("UTC+8", 8*60*60))
	todayEnd := todayStart.AddDate(0, 0, 1)
	now := todayStart.Add(12 * time.Hour)

	mock.ExpectQuery(regexp.QuoteMeta("COUNT(CASE WHEN created_at >= $1 AND created_at < $2 THEN 1 END) as today_new_users")).
		WithArgs(todayStart, todayEnd).
		WillReturnRows(sqlmock.NewRows([]string{"total_users", "today_new_users"}).AddRow(12, 3))
	mock.ExpectQuery("FROM api_keys").
		WithArgs(service.StatusActive).
		WillReturnRows(sqlmock.NewRows([]string{"total_api_keys", "active_api_keys"}).AddRow(8, 7))
	mock.ExpectQuery("FROM accounts").
		WithArgs(service.StatusActive, service.StatusError, now, now).
		WillReturnRows(sqlmock.NewRows([]string{"total_accounts", "normal_accounts", "error_accounts", "ratelimit_accounts", "overload_accounts"}).AddRow(5, 4, 1, 0, 0))

	stats := &usagestats.DashboardStats{}
	err = repo.fillDashboardEntityStats(context.Background(), stats, todayStart, todayEnd, now)
	require.NoError(t, err)
	require.Equal(t, int64(12), stats.TotalUsers)
	require.Equal(t, int64(3), stats.TodayNewUsers)
	require.NoError(t, mock.ExpectationsWereMet())
}
