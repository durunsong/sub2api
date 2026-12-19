package service

import (
	"context"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
)

type ManualDailyResetRequest struct {
	SubscriptionID   int64
	UserID           int64
	Now              time.Time
	WindowStart      time.Time
	RestartTerm      bool
	CurrentStatus    string
	CurrentStartsAt  time.Time
	CurrentExpiresAt time.Time
	CreditsBefore    int
	NewStartsAt      time.Time
	NewExpiresAt     time.Time
}

type ManualDailyResetResult struct {
	MutationApplied bool
	CreditsBefore   int
	CreditsAfter    int
	RestartedTerm   bool
}

type ConsumeResetCardRequest struct {
	SubscriptionID int64
	UserID         int64
	ValidityDays   int
	Now            time.Time
	MaxExpiresAt   time.Time
	IdempotencyKey string
	Automatic      bool
}

type ConsumeResetCardResult struct {
	CardID          int64
	ValidityDays    int
	ConsumedAt      time.Time
	MutationApplied bool
}

type UserSubscriptionResetCardRepository interface {
	GrantResetCard(ctx context.Context, subscriptionID int64, validityDays int, source PurchaseSource) (bool, error)
	LockResetCardSubscription(ctx context.Context, subscriptionID, userID int64) error
	ConsumeResetCard(ctx context.Context, request ConsumeResetCardRequest) (ConsumeResetCardResult, error)
	ListAvailableResetCardGroups(ctx context.Context, subscriptionIDs []int64) ([]ResetCardGroup, error)
}

type UserSubscriptionRepository interface {
	Create(ctx context.Context, sub *UserSubscription) error
	GetByID(ctx context.Context, id int64) (*UserSubscription, error)
	GetByIDForUpdate(ctx context.Context, id int64) (*UserSubscription, error)
	GetByIDIncludeDeleted(ctx context.Context, id int64) (*UserSubscription, error)
	GetByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (*UserSubscription, error)
	GetActiveByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (*UserSubscription, error)
	Update(ctx context.Context, sub *UserSubscription) error
	Delete(ctx context.Context, id int64) error
	Restore(ctx context.Context, subscriptionID int64, restoredStatus string) (*UserSubscription, error)

	ListByUserID(ctx context.Context, userID int64) ([]UserSubscription, error)
	ListActiveByUserID(ctx context.Context, userID int64) ([]UserSubscription, error)
	ListByGroupID(ctx context.Context, groupID int64, params pagination.PaginationParams) ([]UserSubscription, *pagination.PaginationResult, error)
	List(ctx context.Context, params pagination.PaginationParams, userID, groupID *int64, status, platform, sortBy, sortOrder string, tokenQuotaOnly bool) ([]UserSubscription, *pagination.PaginationResult, error)

	ExistsByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (bool, error)
	ExistsActiveByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (bool, error)
	ExtendExpiry(ctx context.Context, subscriptionID int64, newExpiresAt time.Time) error
	UpdateStatus(ctx context.Context, subscriptionID int64, status string) error
	UpdateNotes(ctx context.Context, subscriptionID int64, notes string) error
	AddManualResetCredits(ctx context.Context, subscriptionID int64, delta int) error
	// ResetDailyQuota atomically consumes one credit and clears daily usage only.
	// It returns ErrManualResetConflict when no row satisfies ownership, credit,
	// soft-delete, status, and validity predicates.
	ResetDailyQuota(ctx context.Context, request ManualDailyResetRequest) (ManualDailyResetResult, error)

	// ActivateWindows 首次使用时激活用量窗口。日窗口按日历日对齐，锚点为当天 0 点
	// （dailyStart）；周/月窗口为期限对齐滚动窗口，锚点为激活时刻（periodicStart）。
	// 仅当三个窗口均未激活时生效。
	ActivateWindows(ctx context.Context, id int64, dailyStart, periodicStart time.Time) error
	// ResetUsageWindows 手动重置所选窗口的用量。日窗口锚点写入 dailyStart（当天 0 点，
	// 保持 0 点刷新节奏不漂移）；周/月窗口锚点写入 periodicStart（重置时刻）。
	ResetUsageWindows(ctx context.Context, id int64, resetDaily, resetWeekly, resetMonthly bool, dailyStart, periodicStart time.Time) error
	ResetDailyUsage(ctx context.Context, id int64, expectedWindowStart *time.Time, newWindowStart time.Time) error
	ResetWeeklyUsage(ctx context.Context, id int64, expectedWindowStart *time.Time, newWindowStart time.Time) error
	ResetMonthlyUsage(ctx context.Context, id int64, expectedWindowStart *time.Time, newWindowStart time.Time) error
	IncrementUsage(ctx context.Context, id int64, costUSD float64, tokens int64) error

	BatchUpdateExpiredStatus(ctx context.Context) (int64, error)
}

type UserSubscriptionAutoResetRepository interface {
	SetAutoResetEnabled(ctx context.Context, subscriptionID, userID int64, enabled bool) (*UserSubscription, error)
}
