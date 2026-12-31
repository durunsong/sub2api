package repository

import (
	"context"
	"errors"
	"time"

	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/group"
	"github.com/Wei-Shaw/sub2api/ent/predicate"
	"github.com/Wei-Shaw/sub2api/ent/schema/mixins"
	"github.com/Wei-Shaw/sub2api/ent/user"
	"github.com/Wei-Shaw/sub2api/ent/usersubscription"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

type userSubscriptionRepository struct {
	client *dbent.Client
}

func NewUserSubscriptionRepository(client *dbent.Client) service.UserSubscriptionRepository {
	return &userSubscriptionRepository{client: client}
}

func (r *userSubscriptionRepository) Create(ctx context.Context, sub *service.UserSubscription) error {
	if sub == nil {
		return service.ErrSubscriptionNilInput
	}

	if dbent.TxFromContext(ctx) == nil {
		tx, err := r.client.Tx(ctx)
		if err != nil && !errors.Is(err, dbent.ErrTxStarted) {
			return err
		}
		if err == nil {
			defer tx.Rollback()
			if err := r.Create(dbent.NewTxContext(ctx, tx), sub); err != nil {
				return err
			}
			return tx.Commit()
		}
	}
	client := clientFromContext(ctx, r.client)
	lockedGroup, err := client.Group.Query().Where(group.IDEQ(sub.GroupID)).ForShare().Only(ctx)
	if err != nil {
		return err
	}
	if lockedGroup.TokenQuota.Enabled != sub.TokenQuotaEnabled {
		return service.ErrTokenQuotaOperation
	}
	builder := client.UserSubscription.Create().
		SetUserID(sub.UserID).
		SetGroupID(sub.GroupID).
		SetExpiresAt(sub.ExpiresAt).
		SetNillableDailyWindowStart(sub.DailyWindowStart).
		SetNillableWeeklyWindowStart(sub.WeeklyWindowStart).
		SetNillableMonthlyWindowStart(sub.MonthlyWindowStart).
		SetDailyUsageUsd(sub.DailyUsageUSD).
		SetWeeklyUsageUsd(sub.WeeklyUsageUSD).
		SetMonthlyUsageUsd(sub.MonthlyUsageUSD).
		SetTokenQuotaEnabled(sub.TokenQuotaEnabled).
		SetManualResetCredits(sub.ManualResetCredits).
		SetNillableAssignedBy(sub.AssignedBy)

	if sub.StartsAt.IsZero() {
		builder.SetStartsAt(time.Now())
	} else {
		builder.SetStartsAt(sub.StartsAt)
	}
	if sub.Status != "" {
		builder.SetStatus(sub.Status)
	}
	if !sub.AssignedAt.IsZero() {
		builder.SetAssignedAt(sub.AssignedAt)
	}
	// Keep compatibility with historical behavior: always store notes as a string value.
	builder.SetNotes(sub.Notes)

	created, err := builder.Save(ctx)
	if err == nil {
		applyUserSubscriptionEntityToService(sub, created)
	}
	return translatePersistenceError(err, nil, service.ErrSubscriptionAlreadyExists)
}

func (r *userSubscriptionRepository) GetByID(ctx context.Context, id int64) (*service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	m, err := client.UserSubscription.Query().
		Where(usersubscription.IDEQ(id)).
		WithUser().
		WithGroup().
		WithAssignedByUser().
		Only(ctx)
	if err != nil {
		return nil, translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
	}
	return userSubscriptionEntityToService(m), nil
}

func (r *userSubscriptionRepository) GetByIDForUpdate(ctx context.Context, id int64) (*service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	m, err := client.UserSubscription.Query().
		Where(usersubscription.IDEQ(id)).
		ForUpdate().
		Only(ctx)
	if err != nil {
		return nil, translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
	}
	return userSubscriptionEntityToService(m), nil
}

func (r *userSubscriptionRepository) GetByIDIncludeDeleted(ctx context.Context, id int64) (*service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	queryCtx := mixins.SkipSoftDelete(ctx)
	m, err := client.UserSubscription.Query().
		Where(usersubscription.IDEQ(id)).
		WithUser().
		WithGroup().
		WithAssignedByUser().
		Only(queryCtx)
	if err != nil {
		return nil, translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
	}
	return userSubscriptionEntityToServicePreserveStatus(m), nil
}

func (r *userSubscriptionRepository) GetByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (*service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	m, err := client.UserSubscription.Query().
		Where(usersubscription.UserIDEQ(userID), usersubscription.GroupIDEQ(groupID)).
		WithGroup().
		Only(ctx)
	if err != nil {
		return nil, translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
	}
	return userSubscriptionEntityToService(m), nil
}

func (r *userSubscriptionRepository) GetActiveByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (*service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	m, err := client.UserSubscription.Query().
		Where(
			usersubscription.UserIDEQ(userID),
			usersubscription.GroupIDEQ(groupID),
			usersubscription.StatusEQ(service.SubscriptionStatusActive),
			usersubscription.Or(usersubscription.TokenQuotaEnabledEQ(true), usersubscription.ExpiresAtGT(time.Now())),
		).
		WithGroup().
		Only(ctx)
	if err != nil {
		return nil, translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
	}
	return userSubscriptionEntityToService(m), nil
}

func (r *userSubscriptionRepository) Update(ctx context.Context, sub *service.UserSubscription) error {
	if sub == nil {
		return service.ErrSubscriptionNilInput
	}

	client := clientFromContext(ctx, r.client)
	builder := client.UserSubscription.UpdateOneID(sub.ID).
		SetUserID(sub.UserID).
		SetGroupID(sub.GroupID).
		SetStartsAt(sub.StartsAt).
		SetExpiresAt(sub.ExpiresAt).
		SetStatus(sub.Status).
		SetNillableDailyWindowStart(sub.DailyWindowStart).
		SetNillableWeeklyWindowStart(sub.WeeklyWindowStart).
		SetNillableMonthlyWindowStart(sub.MonthlyWindowStart).
		SetDailyUsageUsd(sub.DailyUsageUSD).
		SetWeeklyUsageUsd(sub.WeeklyUsageUSD).
		SetMonthlyUsageUsd(sub.MonthlyUsageUSD).
		SetDailyUsageTokens(sub.DailyUsageTokens).
		SetWeeklyUsageTokens(sub.WeeklyUsageTokens).
		SetMonthlyUsageTokens(sub.MonthlyUsageTokens).
		SetManualResetCredits(sub.ManualResetCredits).
		SetNillableAssignedBy(sub.AssignedBy).
		SetAssignedAt(sub.AssignedAt).
		SetNotes(sub.Notes)

	updated, err := builder.Save(ctx)
	if err == nil {
		applyUserSubscriptionEntityToService(sub, updated)
		return nil
	}
	return translatePersistenceError(err, service.ErrSubscriptionNotFound, service.ErrSubscriptionAlreadyExists)
}

func (r *userSubscriptionRepository) SetAutoResetEnabled(ctx context.Context, subscriptionID, userID int64, enabled bool) (*service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	updated, err := client.UserSubscription.Update().
		Where(usersubscription.IDEQ(subscriptionID), usersubscription.UserIDEQ(userID)).
		SetAutoResetEnabled(enabled).
		Save(ctx)
	if err != nil {
		return nil, err
	}
	if updated == 0 {
		return nil, service.ErrSubscriptionNotFound
	}
	return r.GetByID(ctx, subscriptionID)
}

func (r *userSubscriptionRepository) Delete(ctx context.Context, id int64) error {
	// Match GORM semantics: deleting a missing row is not an error.
	client := clientFromContext(ctx, r.client)
	_, err := client.UserSubscription.Delete().Where(usersubscription.IDEQ(id)).Exec(ctx)
	return err
}

func (r *userSubscriptionRepository) Restore(ctx context.Context, subscriptionID int64, restoredStatus string) (*service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	queryCtx := mixins.SkipSoftDelete(ctx)
	_, err := client.UserSubscription.UpdateOneID(subscriptionID).
		SetStatus(restoredStatus).
		ClearDeletedAt().
		SetUpdatedAt(time.Now()).
		Save(queryCtx)
	if err != nil {
		return nil, translatePersistenceError(err, service.ErrSubscriptionNotFound, service.ErrSubscriptionRestoreConflict)
	}
	return r.GetByID(ctx, subscriptionID)
}

func (r *userSubscriptionRepository) ListByUserID(ctx context.Context, userID int64) ([]service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	subs, err := client.UserSubscription.Query().
		Where(usersubscription.UserIDEQ(userID)).
		WithGroup().
		Order(dbent.Desc(usersubscription.FieldCreatedAt)).
		All(ctx)
	if err != nil {
		return nil, err
	}
	return userSubscriptionEntitiesToService(subs), nil
}

func (r *userSubscriptionRepository) ListActiveByUserID(ctx context.Context, userID int64) ([]service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	subs, err := client.UserSubscription.Query().
		Where(
			usersubscription.UserIDEQ(userID),
			usersubscription.StatusEQ(service.SubscriptionStatusActive),
			usersubscription.Or(usersubscription.TokenQuotaEnabledEQ(true), usersubscription.ExpiresAtGT(time.Now())),
		).
		WithGroup().
		Order(dbent.Desc(usersubscription.FieldCreatedAt)).
		All(ctx)
	if err != nil {
		return nil, err
	}
	return userSubscriptionEntitiesToService(subs), nil
}

func (r *userSubscriptionRepository) ListByGroupID(ctx context.Context, groupID int64, params pagination.PaginationParams) ([]service.UserSubscription, *pagination.PaginationResult, error) {
	client := clientFromContext(ctx, r.client)
	q := client.UserSubscription.Query().Where(usersubscription.GroupIDEQ(groupID))

	total, err := q.Clone().Count(ctx)
	if err != nil {
		return nil, nil, err
	}

	subs, err := q.
		WithUser().
		WithGroup().
		Order(dbent.Desc(usersubscription.FieldCreatedAt)).
		Offset(params.Offset()).
		Limit(params.Limit()).
		All(ctx)
	if err != nil {
		return nil, nil, err
	}

	return userSubscriptionEntitiesToService(subs), paginationResultFromTotal(int64(total), params), nil
}

func (r *userSubscriptionRepository) List(ctx context.Context, params pagination.PaginationParams, userID, groupID *int64, status, platform, sortBy, sortOrder string, tokenQuotaOnly bool) ([]service.UserSubscription, *pagination.PaginationResult, error) {
	client := clientFromContext(ctx, r.client)
	q := client.UserSubscription.Query()
	includeSoftDeleted := status == "" || status == service.SubscriptionStatusRevoked
	if userID != nil {
		q = q.Where(usersubscription.UserIDEQ(*userID))
	}
	if groupID != nil {
		q = q.Where(usersubscription.GroupIDEQ(*groupID))
	}
	if tokenQuotaOnly {
		q = q.Where(usersubscription.TokenQuotaEnabledEQ(true))
	}
	if platform != "" {
		groupPredicates := []predicate.Group{group.PlatformEQ(platform)}
		if includeSoftDeleted {
			groupPredicates = append(groupPredicates, group.DeletedAtIsNil())
		}
		q = q.Where(usersubscription.HasGroupWith(groupPredicates...))
	}

	// Status filtering with real-time expiration check
	now := time.Now()
	switch status {
	case service.SubscriptionStatusActive, service.SubscriptionFilterActiveAvailable:
		// Active: status is active AND not yet expired
		q = q.Where(
			usersubscription.StatusEQ(service.SubscriptionStatusActive),
			usersubscription.Or(usersubscription.TokenQuotaEnabledEQ(true), usersubscription.ExpiresAtGT(now)),
		)
		if status == service.SubscriptionFilterActiveAvailable {
			q = q.Where(activeSubscriptionWithQuotaRemaining(now))
		}
	case service.SubscriptionStatusExpired:
		// Expired: status is expired OR (status is active but already expired)
		q = q.Where(
			usersubscription.Or(
				usersubscription.StatusEQ(service.SubscriptionStatusExpired),
				usersubscription.And(
					usersubscription.StatusEQ(service.SubscriptionStatusActive),
					usersubscription.TokenQuotaEnabledEQ(false),
					usersubscription.ExpiresAtLTE(now),
				),
			),
		)
	case service.SubscriptionStatusRevoked:
		// Revoked is a DTO/API display state backed by user_subscriptions.deleted_at.
		q = q.Where(usersubscription.DeletedAtNotNil())
	case "":
		// No filter. Use SkipSoftDelete below so admin "all status" includes revoked history.
	default:
		// Other persisted status.
		q = q.Where(usersubscription.StatusEQ(status))
	}

	queryCtx := ctx
	if includeSoftDeleted {
		queryCtx = mixins.SkipSoftDelete(ctx)
	}

	total, err := q.Clone().Count(queryCtx)
	if err != nil {
		return nil, nil, err
	}

	if !includeSoftDeleted {
		q = q.WithUser().WithGroup().WithAssignedByUser()
	}

	// Determine sort field
	var field string
	switch sortBy {
	case "expires_at":
		field = usersubscription.FieldExpiresAt
	case "status":
		field = usersubscription.FieldStatus
	default:
		field = usersubscription.FieldCreatedAt
	}

	// Determine sort order (default: desc)
	if sortOrder == "asc" && sortBy != "" {
		q = q.Order(dbent.Asc(field))
	} else {
		q = q.Order(dbent.Desc(field))
	}

	subs, err := q.
		Offset(params.Offset()).
		Limit(params.Limit()).
		All(queryCtx)
	if err != nil {
		return nil, nil, err
	}

	result := userSubscriptionEntitiesToService(subs)
	if includeSoftDeleted {
		if err := r.attachUserSubscriptionRelations(ctx, result); err != nil {
			return nil, nil, err
		}
	}

	return result, paginationResultFromTotal(int64(total), params), nil
}

func activeSubscriptionWithQuotaRemaining(now time.Time) predicate.UserSubscription {
	today := timezone.StartOfDay(now)
	timezoneName := timezone.Name()

	return predicate.UserSubscription(func(subscription *entsql.Selector) {
		groups := entsql.Table(group.Table)
		matchingGroup := entsql.Select(groups.C(group.FieldID)).
			From(groups).
			Where(entsql.And(
				entsql.ColumnsEQ(groups.C(group.FieldID), subscription.C(usersubscription.FieldGroupID)),
				quotaDimensionAvailable(
					groups.C(group.FieldDailyLimitUsd),
					subscription.C(usersubscription.FieldDailyUsageUsd),
					dailySubscriptionWindowReset(subscription, today, timezoneName),
				),
				quotaDimensionAvailable(
					groups.C(group.FieldWeeklyLimitUsd),
					subscription.C(usersubscription.FieldWeeklyUsageUsd),
					periodicSubscriptionWindowReset(subscription, usersubscription.FieldWeeklyWindowStart, 7*24*time.Hour, now, timezoneName),
				),
				quotaDimensionAvailable(
					groups.C(group.FieldMonthlyLimitUsd),
					subscription.C(usersubscription.FieldMonthlyUsageUsd),
					nil, // 周期额度在到期前不会自动重新发放。
				),
			))
		subscription.Where(entsql.Or(
			entsql.And(entsql.EQ(subscription.C(usersubscription.FieldTokenQuotaEnabled), true), entsql.ColumnsLT(subscription.C(usersubscription.FieldTokenQuotaUsed), subscription.C(usersubscription.FieldTokenQuotaTotal))),
			entsql.And(entsql.EQ(subscription.C(usersubscription.FieldTokenQuotaEnabled), false), entsql.Exists(matchingGroup)),
		))
	})
}

func quotaDimensionAvailable(limitColumn, usageColumn string, windowReset *entsql.Predicate) *entsql.Predicate {
	predicates := []*entsql.Predicate{
		entsql.IsNull(limitColumn),
		entsql.LTE(limitColumn, 0),
		entsql.ColumnsLT(usageColumn, limitColumn),
	}
	if windowReset != nil {
		predicates = append(predicates, windowReset)
	}
	return entsql.Or(predicates...)
}

func dailySubscriptionWindowReset(subscription *entsql.Selector, today time.Time, timezoneName string) *entsql.Predicate {
	return entsql.And(
		entsql.LT(subscription.C(usersubscription.FieldDailyWindowStart), today),
		entsql.P(func(builder *entsql.Builder) {
			builder.Ident(subscription.C(usersubscription.FieldExpiresAt)).
				WriteString(" > (").
				Ident(subscription.C(usersubscription.FieldStartsAt)).
				WriteString(" AT TIME ZONE ").
				Arg(timezoneName).
				WriteString(" + INTERVAL '1 day') AT TIME ZONE ").
				Arg(timezoneName)
		}),
	)
}

func periodicSubscriptionWindowReset(subscription *entsql.Selector, windowField string, period time.Duration, now time.Time, timezoneName string) *entsql.Predicate {
	return entsql.P(func(builder *entsql.Builder) {
		writePeriodicWindowAnchor(builder, subscription, windowField, timezoneName).
			WriteString(" + make_interval(secs => ").
			Arg(int64(period / time.Second)).
			WriteString(")").
			WriteString(" <= ").
			Arg(now).
			WriteString(" AND ")
		writePeriodicWindowAnchor(builder, subscription, windowField, timezoneName).
			WriteString(" + make_interval(secs => ").
			Arg(int64(period / time.Second)).
			WriteString(")").
			WriteString(" < ").
			Ident(subscription.C(usersubscription.FieldExpiresAt))
	})
}

func writePeriodicWindowAnchor(builder *entsql.Builder, subscription *entsql.Selector, windowField, timezoneName string) *entsql.Builder {
	windowColumn := subscription.C(windowField)
	startsAtColumn := subscription.C(usersubscription.FieldStartsAt)
	return builder.WriteString("(CASE WHEN ").
		Ident(windowColumn).
		WriteString(" = (date_trunc('day', ").
		Ident(startsAtColumn).
		WriteString(" AT TIME ZONE ").
		Arg(timezoneName).
		WriteString(") AT TIME ZONE ").
		Arg(timezoneName).
		WriteString(") AND ").
		Ident(windowColumn).
		WriteString(" < ").
		Ident(startsAtColumn).
		WriteString(" THEN ").
		Ident(startsAtColumn).
		WriteString(" ELSE ").
		Ident(windowColumn).
		WriteString(" END)")
}

func (r *userSubscriptionRepository) ExistsByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (bool, error) {
	client := clientFromContext(ctx, r.client)
	return client.UserSubscription.Query().
		Where(usersubscription.UserIDEQ(userID), usersubscription.GroupIDEQ(groupID)).
		Exist(ctx)
}

func (r *userSubscriptionRepository) ExistsActiveByUserIDAndGroupID(ctx context.Context, userID, groupID int64) (bool, error) {
	return r.ExistsByUserIDAndGroupID(ctx, userID, groupID)
}

func (r *userSubscriptionRepository) ExtendExpiry(ctx context.Context, subscriptionID int64, newExpiresAt time.Time) error {
	client := clientFromContext(ctx, r.client)
	_, err := client.UserSubscription.UpdateOneID(subscriptionID).
		SetExpiresAt(newExpiresAt).
		Save(ctx)
	return translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
}

func (r *userSubscriptionRepository) UpdateStatus(ctx context.Context, subscriptionID int64, status string) error {
	client := clientFromContext(ctx, r.client)
	_, err := client.UserSubscription.UpdateOneID(subscriptionID).
		SetStatus(status).
		Save(ctx)
	return translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
}

func (r *userSubscriptionRepository) UpdateNotes(ctx context.Context, subscriptionID int64, notes string) error {
	client := clientFromContext(ctx, r.client)
	_, err := client.UserSubscription.UpdateOneID(subscriptionID).
		SetNotes(notes).
		Save(ctx)
	return translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
}

func (r *userSubscriptionRepository) GrantResetCard(ctx context.Context, subscriptionID int64, validityDays int, source service.PurchaseSource) (bool, error) {
	client := clientFromContext(ctx, r.client)
	// Serialize card issuance with subscription deletion/status changes and concurrent redemptions.
	rows, err := client.QueryContext(ctx, `SELECT id FROM user_subscriptions WHERE id = $1 AND deleted_at IS NULL AND NOT token_quota_enabled AND status IN ('active', 'expired') FOR UPDATE`, subscriptionID)
	if err != nil {
		return false, err
	}
	if !rows.Next() {
		err := rows.Err()
		_ = rows.Close()
		if err != nil {
			return false, err
		}
		return false, service.ErrResetCardNotFound
	}
	var lockedID int64
	if err := rows.Scan(&lockedID); err != nil {
		_ = rows.Close()
		return false, err
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return false, err
	}
	_ = rows.Close()
	result, err := client.ExecContext(ctx, `
		INSERT INTO user_subscription_reset_cards
			(user_subscription_id, validity_days, source_type, source_reference, source_sequence, created_at)
		VALUES ($1, $2, $3, $4, 1, NOW())
		ON CONFLICT (user_subscription_id, source_type, source_reference, source_sequence) DO NOTHING`,
		subscriptionID, validityDays, source.Type, source.Reference)
	if err != nil {
		return false, err
	}
	affected, err := result.RowsAffected()
	if err != nil || affected == 0 {
		return false, err
	}
	if err := r.AddManualResetCredits(ctx, subscriptionID, 1); err != nil {
		return false, err
	}
	return true, nil
}

const lockResetCardSubscriptionSQL = `
	SELECT id
	FROM user_subscriptions
	WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL AND NOT token_quota_enabled AND status IN ('active', 'expired')
	FOR UPDATE`

func (r *userSubscriptionRepository) LockResetCardSubscription(ctx context.Context, subscriptionID, userID int64) error {
	client := clientFromContext(ctx, r.client)
	rows, err := client.QueryContext(ctx, lockResetCardSubscriptionSQL, subscriptionID, userID)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return err
		}
		return service.ErrResetCardNotFound
	}
	var lockedID int64
	if err := rows.Scan(&lockedID); err != nil {
		return err
	}
	return rows.Err()
}

const consumeResetCardSQL = `
	WITH statement_clock AS (
		SELECT CURRENT_TIMESTAMP AS now
	), already_consumed AS (
		SELECT c.id, c.validity_days, c.consumed_at, FALSE AS mutation_applied
		FROM user_subscription_reset_cards c
		WHERE c.user_subscription_id = $1 AND c.consume_idempotency_key = $4 AND c.voided_at IS NULL
	), selected_card AS (
		SELECT c.id, c.validity_days, GREATEST(clock.now, c.created_at) AS consumed_at,
			LEAST(GREATEST(clock.now, c.created_at) + make_interval(days => CASE WHEN $2 = 0 THEN c.validity_days ELSE $2 END), $3) AS expires_at
		FROM user_subscription_reset_cards c
		CROSS JOIN statement_clock clock
		WHERE c.user_subscription_id = $1 AND c.consumed_at IS NULL AND c.voided_at IS NULL AND ($2 = 0 OR c.validity_days = $2)
		  AND NOT EXISTS (SELECT 1 FROM already_consumed)
		ORDER BY CASE WHEN $2 = 0 THEN c.validity_days ELSE 0 END, c.id FOR UPDATE LIMIT 1
	), consumed AS (
		UPDATE user_subscription_reset_cards c
		SET consumed_at = sc.consumed_at, consume_idempotency_key = $4, auto_consumed = $5
		FROM selected_card sc WHERE c.id = sc.id
		RETURNING c.id, sc.validity_days, c.consumed_at, sc.expires_at
	), updated AS (
		UPDATE user_subscriptions us
		SET starts_at = consumed.consumed_at,
			expires_at = consumed.expires_at,
			status = 'active', daily_window_start = consumed.consumed_at,
			weekly_window_start = consumed.consumed_at, monthly_window_start = consumed.consumed_at,
			daily_usage_usd = 0, weekly_usage_usd = 0, monthly_usage_usd = 0,
			daily_usage_tokens = 0, weekly_usage_tokens = 0, monthly_usage_tokens = 0,
			manual_reset_credits = GREATEST(manual_reset_credits - 1, 0), updated_at = NOW()
		FROM consumed WHERE us.id = $1
		RETURNING consumed.id, consumed.validity_days, consumed.consumed_at, TRUE AS mutation_applied
	)
	SELECT id, validity_days, consumed_at, mutation_applied FROM already_consumed
	UNION ALL
	SELECT id, validity_days, consumed_at, mutation_applied FROM updated`

func (r *userSubscriptionRepository) ConsumeResetCard(ctx context.Context, request service.ConsumeResetCardRequest) (service.ConsumeResetCardResult, error) {
	client := clientFromContext(ctx, r.client)
	rows, err := client.QueryContext(ctx, consumeResetCardSQL, request.SubscriptionID, request.ValidityDays, request.MaxExpiresAt, request.IdempotencyKey, request.Automatic)
	if err != nil {
		return service.ConsumeResetCardResult{}, err
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		return service.ConsumeResetCardResult{}, service.ErrResetCardNotFound
	}
	var result service.ConsumeResetCardResult
	if err := rows.Scan(&result.CardID, &result.ValidityDays, &result.ConsumedAt, &result.MutationApplied); err != nil {
		return service.ConsumeResetCardResult{}, err
	}
	return result, rows.Err()
}

// ListSubscriptionModelTokens mirrors UsageLog.TotalTokens. A zero USD cost does not imply zero Token usage.
func (r *userSubscriptionRepository) ListSubscriptionModelTokens(ctx context.Context, userID int64, ids []int64) (map[int64]map[string]int64, error) {
	result := make(map[int64]map[string]int64)
	if len(ids) == 0 {
		return result, nil
	}
	modelExpr := resolveModelDimensionExpression(usagestats.ModelSourceRequested)
	rows, err := clientFromContext(ctx, r.client).QueryContext(ctx, `
		SELECT subscription_id, `+modelExpr+`,
		       SUM(input_tokens::bigint + output_tokens + cache_creation_tokens + cache_read_tokens)
		FROM usage_logs
		WHERE user_id = $1 AND subscription_id = ANY($2) AND billing_type = $3
		GROUP BY subscription_id, 2`, userID, pq.Array(ids), service.BillingTypeSubscription)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, tokens int64
		var model string
		if err := rows.Scan(&id, &model, &tokens); err != nil {
			return nil, err
		}
		if tokens <= 0 || model == "" {
			continue
		}
		if result[id] == nil {
			result[id] = make(map[string]int64)
		}
		result[id][model] = tokens
	}
	return result, rows.Err()
}

const listAvailableResetCardGroupsSQL = `
	SELECT user_subscription_id, validity_days, COUNT(*)
	FROM user_subscription_reset_cards
	WHERE user_subscription_id = ANY($1) AND consumed_at IS NULL AND voided_at IS NULL
	GROUP BY user_subscription_id, validity_days
	ORDER BY user_subscription_id, validity_days`

func (r *userSubscriptionRepository) ListAvailableResetCardGroups(ctx context.Context, subscriptionIDs []int64) ([]service.ResetCardGroup, error) {
	if len(subscriptionIDs) == 0 {
		return []service.ResetCardGroup{}, nil
	}
	client := clientFromContext(ctx, r.client)
	rows, err := client.QueryContext(ctx, listAvailableResetCardGroupsSQL, pq.Array(subscriptionIDs))
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	groups := make([]service.ResetCardGroup, 0)
	for rows.Next() {
		var group service.ResetCardGroup
		if err := rows.Scan(&group.SubscriptionID, &group.ValidityDays, &group.AvailableCount); err != nil {
			return nil, err
		}
		groups = append(groups, group)
	}
	return groups, rows.Err()
}

func (r *userSubscriptionRepository) AddManualResetCredits(ctx context.Context, subscriptionID int64, delta int) error {
	if delta == 0 {
		return nil
	}
	client := clientFromContext(ctx, r.client)
	_, err := client.UserSubscription.UpdateOneID(subscriptionID).
		AddManualResetCredits(delta).
		Save(ctx)
	return translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
}

// ResetDailyQuota consumes one credit and returns the database-observed transition
// from the same UPDATE statement. The CTE locks the eligible row so concurrent
// reset/repurchase operations report the actual serialized before/after values.
const resetDailyQuotaSQL = `
		WITH eligible AS (
			SELECT id, manual_reset_credits AS credits_before
			FROM user_subscriptions
			WHERE id = $1
			  AND user_id = $2
			  AND deleted_at IS NULL
			  AND manual_reset_credits > 0
			  AND status = $3
			  AND starts_at = $4
			  AND expires_at = $5
			  AND (
				($9 = FALSE AND status = 'active' AND expires_at > $6)
				OR
				($9 = TRUE AND status IN ('active', 'expired') AND expires_at <= $6 AND expires_at <= starts_at + INTERVAL '1 day')
			  )
			FOR UPDATE
		), updated AS (
			UPDATE user_subscriptions AS us
			SET manual_reset_credits = eligible.credits_before - 1,
				daily_usage_usd = 0,
				daily_usage_tokens = 0,
				daily_window_start = $7,
				status = CASE WHEN $9 THEN 'active' ELSE us.status END,
				starts_at = CASE WHEN $9 THEN $8 ELSE us.starts_at END,
				expires_at = CASE WHEN $9 THEN $10 ELSE us.expires_at END,
				updated_at = NOW()
			FROM eligible
			WHERE us.id = eligible.id
			RETURNING eligible.credits_before, us.manual_reset_credits
		)
		SELECT credits_before, manual_reset_credits FROM updated
	`

func (r *userSubscriptionRepository) ResetDailyQuota(
	ctx context.Context,
	request service.ManualDailyResetRequest,
) (result service.ManualDailyResetResult, err error) {
	const updateSQL = resetDailyQuotaSQL
	rows, err := clientFromContext(ctx, r.client).QueryContext(ctx, updateSQL,
		request.SubscriptionID, request.UserID, request.CurrentStatus,
		request.CurrentStartsAt, request.CurrentExpiresAt, request.Now,
		request.WindowStart, request.NewStartsAt, request.RestartTerm, request.NewExpiresAt,
	)
	if err != nil {
		return service.ManualDailyResetResult{}, err
	}
	defer func() {
		err = errors.Join(err, rows.Close())
	}()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return service.ManualDailyResetResult{}, err
		}
		return service.ManualDailyResetResult{CreditsBefore: -1, CreditsAfter: -1}, service.ErrManualResetConflict
	}
	result = service.ManualDailyResetResult{MutationApplied: true, RestartedTerm: request.RestartTerm}
	if err := rows.Scan(&result.CreditsBefore, &result.CreditsAfter); err != nil {
		return service.ManualDailyResetResult{}, err
	}
	return result, rows.Err()
}

func (r *userSubscriptionRepository) ActivateWindows(ctx context.Context, id int64, dailyStart, periodicStart time.Time) error {
	client := clientFromContext(ctx, r.client)
	n, err := client.UserSubscription.Update().
		Where(
			usersubscription.IDEQ(id),
			usersubscription.DailyWindowStartIsNil(),
			usersubscription.WeeklyWindowStartIsNil(),
			usersubscription.MonthlyWindowStartIsNil(),
		).
		SetDailyWindowStart(dailyStart).
		SetWeeklyWindowStart(periodicStart).
		SetMonthlyWindowStart(periodicStart).
		Save(ctx)
	return r.translateConditionalWindowReset(ctx, client, id, n, err)
}

// ResetUsageWindows records exactly the same successful mutation, including
// when called inside the bulk-action transaction. An insert failure rolls back
// the reset; automatic window maintenance does not call this method.
func (r *userSubscriptionRepository) ResetUsageWindows(ctx context.Context, id int64, resetDaily, resetWeekly, resetMonthly bool, dailyStart, periodicStart time.Time) error {
	if !resetDaily && !resetWeekly && !resetMonthly {
		return service.ErrInvalidInput
	}
	client := clientFromContext(ctx, r.client)
	result, err := client.ExecContext(ctx, `
		WITH updated AS (
			UPDATE user_subscriptions SET
				daily_usage_usd = CASE WHEN $2 THEN 0 ELSE daily_usage_usd END,
				daily_usage_tokens = CASE WHEN $2 THEN 0 ELSE daily_usage_tokens END,
				daily_window_start = CASE WHEN $2 THEN $5 ELSE daily_window_start END,
				weekly_usage_usd = CASE WHEN $3 THEN 0 ELSE weekly_usage_usd END,
				weekly_usage_tokens = CASE WHEN $3 THEN 0 ELSE weekly_usage_tokens END,
				weekly_window_start = CASE WHEN $3 THEN $6 ELSE weekly_window_start END,
				monthly_usage_usd = CASE WHEN $4 THEN 0 ELSE monthly_usage_usd END,
				monthly_usage_tokens = CASE WHEN $4 THEN 0 ELSE monthly_usage_tokens END,
				monthly_window_start = CASE WHEN $4 THEN $6 ELSE monthly_window_start END,
				updated_at = NOW()
			WHERE id = $1 AND deleted_at IS NULL
			RETURNING id
		)
		INSERT INTO user_subscription_quota_resets (user_subscription_id, reset_at, daily, weekly, monthly)
		SELECT id, $6, $2, $3, $4 FROM updated`, id, resetDaily, resetWeekly, resetMonthly, dailyStart, periodicStart)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return service.ErrSubscriptionNotFound
	}
	return nil
}

func (r *userSubscriptionRepository) ResetDailyUsage(ctx context.Context, id int64, expectedWindowStart *time.Time, newWindowStart time.Time) error {
	client := clientFromContext(ctx, r.client)
	query := client.UserSubscription.Update().Where(usersubscription.IDEQ(id))
	if expectedWindowStart == nil {
		query = query.Where(usersubscription.DailyWindowStartIsNil())
	} else {
		query = query.Where(usersubscription.DailyWindowStartEQ(*expectedWindowStart))
	}
	n, err := query.
		SetDailyUsageUsd(0).
		SetDailyUsageTokens(0).
		SetDailyWindowStart(newWindowStart).
		Save(ctx)
	return r.translateConditionalWindowReset(ctx, client, id, n, err)
}

func (r *userSubscriptionRepository) ResetWeeklyUsage(ctx context.Context, id int64, expectedWindowStart *time.Time, newWindowStart time.Time) error {
	client := clientFromContext(ctx, r.client)
	query := client.UserSubscription.Update().Where(usersubscription.IDEQ(id))
	if expectedWindowStart == nil {
		query = query.Where(usersubscription.WeeklyWindowStartIsNil())
	} else {
		query = query.Where(usersubscription.WeeklyWindowStartEQ(*expectedWindowStart))
	}
	n, err := query.
		SetWeeklyUsageUsd(0).
		SetWeeklyUsageTokens(0).
		SetWeeklyWindowStart(newWindowStart).
		Save(ctx)
	return r.translateConditionalWindowReset(ctx, client, id, n, err)
}

func (r *userSubscriptionRepository) ResetMonthlyUsage(ctx context.Context, id int64, expectedWindowStart *time.Time, newWindowStart time.Time) error {
	client := clientFromContext(ctx, r.client)
	query := client.UserSubscription.Update().Where(usersubscription.IDEQ(id))
	if expectedWindowStart == nil {
		query = query.Where(usersubscription.MonthlyWindowStartIsNil())
	} else {
		query = query.Where(usersubscription.MonthlyWindowStartEQ(*expectedWindowStart))
	}
	n, err := query.
		SetMonthlyUsageUsd(0).
		SetMonthlyUsageTokens(0).
		SetMonthlyWindowStart(newWindowStart).
		Save(ctx)
	return r.translateConditionalWindowReset(ctx, client, id, n, err)
}

func (r *userSubscriptionRepository) translateConditionalWindowReset(ctx context.Context, client *dbent.Client, id int64, affected int, err error) error {
	if err != nil {
		return translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
	}
	if affected > 0 {
		return nil
	}

	// A stale reset is an expected no-op: another request already advanced the
	// window. Preserve not-found semantics for callers that target a missing row.
	exists, err := client.UserSubscription.Query().Where(usersubscription.IDEQ(id)).Exist(ctx)
	if err != nil {
		return translatePersistenceError(err, service.ErrSubscriptionNotFound, nil)
	}
	if !exists {
		return service.ErrSubscriptionNotFound
	}
	return nil
}

// IncrementUsage 原子性地累加订阅用量（USD + 原始 token）。
// 限额检查已在请求前由 BillingCacheService.CheckBillingEligibility 完成，
// 此处仅负责记录实际消费，确保消费数据的完整性。
// tokens 使用请求原始 token 数，不受分组倍率影响。
func (r *userSubscriptionRepository) IncrementUsage(ctx context.Context, id int64, costUSD float64, tokens int64) error {
	const updateSQL = `
		UPDATE user_subscriptions us
		SET
			daily_usage_usd = us.daily_usage_usd + $1,
			weekly_usage_usd = us.weekly_usage_usd + $1,
			monthly_usage_usd = us.monthly_usage_usd + $1,
			daily_usage_tokens = us.daily_usage_tokens + $2,
			weekly_usage_tokens = us.weekly_usage_tokens + $2,
			monthly_usage_tokens = us.monthly_usage_tokens + $2,
			updated_at = NOW()
		FROM groups g
		WHERE us.id = $3
			AND us.deleted_at IS NULL
			AND us.group_id = g.id
			AND g.deleted_at IS NULL
	`

	client := clientFromContext(ctx, r.client)
	result, err := client.ExecContext(ctx, updateSQL, costUSD, tokens, id)
	if err != nil {
		return err
	}

	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if affected > 0 {
		return nil
	}

	// affected == 0：订阅不存在或已删除
	return service.ErrSubscriptionNotFound
}

func (r *userSubscriptionRepository) BatchUpdateExpiredStatus(ctx context.Context) (int64, error) {
	client := clientFromContext(ctx, r.client)
	n, err := client.UserSubscription.Update().
		Where(
			usersubscription.StatusEQ(service.SubscriptionStatusActive),
			usersubscription.TokenQuotaEnabledEQ(false),
			usersubscription.ExpiresAtLTE(time.Now()),
		).
		SetStatus(service.SubscriptionStatusExpired).
		Save(ctx)
	return int64(n), err
}

// Extra repository helpers (currently used only by integration tests).

func (r *userSubscriptionRepository) ListExpired(ctx context.Context) ([]service.UserSubscription, error) {
	client := clientFromContext(ctx, r.client)
	subs, err := client.UserSubscription.Query().
		Where(
			usersubscription.StatusEQ(service.SubscriptionStatusActive),
			usersubscription.TokenQuotaEnabledEQ(false),
			usersubscription.ExpiresAtLTE(time.Now()),
		).
		All(ctx)
	if err != nil {
		return nil, err
	}
	return userSubscriptionEntitiesToService(subs), nil
}

func (r *userSubscriptionRepository) CountByGroupID(ctx context.Context, groupID int64) (int64, error) {
	client := clientFromContext(ctx, r.client)
	count, err := client.UserSubscription.Query().Where(usersubscription.GroupIDEQ(groupID)).Count(ctx)
	return int64(count), err
}

func (r *userSubscriptionRepository) CountActiveByGroupID(ctx context.Context, groupID int64) (int64, error) {
	client := clientFromContext(ctx, r.client)
	count, err := client.UserSubscription.Query().
		Where(
			usersubscription.GroupIDEQ(groupID),
			usersubscription.StatusEQ(service.SubscriptionStatusActive),
			usersubscription.Or(usersubscription.TokenQuotaEnabledEQ(true), usersubscription.ExpiresAtGT(time.Now())),
		).
		Count(ctx)
	return int64(count), err
}

func (r *userSubscriptionRepository) DeleteByGroupID(ctx context.Context, groupID int64) (int64, error) {
	client := clientFromContext(ctx, r.client)
	n, err := client.UserSubscription.Delete().Where(usersubscription.GroupIDEQ(groupID)).Exec(ctx)
	return int64(n), err
}

func (r *userSubscriptionRepository) attachUserSubscriptionRelations(ctx context.Context, subs []service.UserSubscription) error {
	if len(subs) == 0 {
		return nil
	}

	userIDs := make([]int64, 0, len(subs))
	groupIDs := make([]int64, 0, len(subs))
	assignedByIDs := make([]int64, 0, len(subs))
	for i := range subs {
		userIDs = append(userIDs, subs[i].UserID)
		groupIDs = append(groupIDs, subs[i].GroupID)
		if subs[i].AssignedBy != nil {
			assignedByIDs = append(assignedByIDs, *subs[i].AssignedBy)
		}
	}

	client := clientFromContext(ctx, r.client)
	users, err := client.User.Query().Where(user.IDIn(uniqueInt64s(userIDs)...)).All(ctx)
	if err != nil {
		return err
	}
	userByID := make(map[int64]*service.User, len(users))
	for _, u := range users {
		userByID[u.ID] = userEntityToService(u)
	}

	groups, err := client.Group.Query().Where(group.IDIn(uniqueInt64s(groupIDs)...)).All(ctx)
	if err != nil {
		return err
	}
	groupByID := make(map[int64]*service.Group, len(groups))
	for _, g := range groups {
		groupByID[g.ID] = groupEntityToService(g)
	}

	assignedByID := map[int64]*service.User{}
	if len(assignedByIDs) > 0 {
		assignedUsers, err := client.User.Query().Where(user.IDIn(uniqueInt64s(assignedByIDs)...)).All(ctx)
		if err != nil {
			return err
		}
		assignedByID = make(map[int64]*service.User, len(assignedUsers))
		for _, u := range assignedUsers {
			assignedByID[u.ID] = userEntityToService(u)
		}
	}

	for i := range subs {
		subs[i].User = userByID[subs[i].UserID]
		subs[i].Group = groupByID[subs[i].GroupID]
		if subs[i].AssignedBy != nil {
			subs[i].AssignedByUser = assignedByID[*subs[i].AssignedBy]
		}
	}
	return nil
}

func uniqueInt64s(values []int64) []int64 {
	seen := make(map[int64]struct{}, len(values))
	out := make([]int64, 0, len(values))
	for _, v := range values {
		if _, ok := seen[v]; ok {
			continue
		}
		seen[v] = struct{}{}
		out = append(out, v)
	}
	return out
}

func userSubscriptionEntityToService(m *dbent.UserSubscription) *service.UserSubscription {
	return userSubscriptionEntityToServiceWithStatusMapping(m, true)
}

func userSubscriptionEntityToServicePreserveStatus(m *dbent.UserSubscription) *service.UserSubscription {
	return userSubscriptionEntityToServiceWithStatusMapping(m, false)
}

func userSubscriptionEntityToServiceWithStatusMapping(m *dbent.UserSubscription, mapDeletedToRevoked bool) *service.UserSubscription {
	if m == nil {
		return nil
	}
	status := m.Status
	if mapDeletedToRevoked && m.DeletedAt != nil {
		status = service.SubscriptionStatusRevoked
	}
	out := &service.UserSubscription{
		ID:                 m.ID,
		UserID:             m.UserID,
		GroupID:            m.GroupID,
		StartsAt:           m.StartsAt,
		ExpiresAt:          m.ExpiresAt,
		Status:             status,
		AutoResetEnabled:   m.AutoResetEnabled,
		DailyWindowStart:   m.DailyWindowStart,
		WeeklyWindowStart:  m.WeeklyWindowStart,
		MonthlyWindowStart: m.MonthlyWindowStart,
		DailyUsageUSD:      m.DailyUsageUsd,
		WeeklyUsageUSD:     m.WeeklyUsageUsd,
		MonthlyUsageUSD:    m.MonthlyUsageUsd,
		DailyUsageTokens:   m.DailyUsageTokens,
		WeeklyUsageTokens:  m.WeeklyUsageTokens,
		MonthlyUsageTokens: m.MonthlyUsageTokens,
		TokenQuotaEnabled:  m.TokenQuotaEnabled,
		TokenQuotaTotal:    m.TokenQuotaTotal,
		TokenQuotaUsed:     m.TokenQuotaUsed,
		ManualResetCredits: m.ManualResetCredits,
		AssignedBy:         m.AssignedBy,
		AssignedAt:         m.AssignedAt,
		Notes:              derefString(m.Notes),
		CreatedAt:          m.CreatedAt,
		UpdatedAt:          m.UpdatedAt,
		DeletedAt:          m.DeletedAt,
	}
	if m.Edges.User != nil {
		out.User = userEntityToService(m.Edges.User)
	}
	if m.Edges.Group != nil {
		out.Group = groupEntityToService(m.Edges.Group)
	}
	if m.Edges.AssignedByUser != nil {
		out.AssignedByUser = userEntityToService(m.Edges.AssignedByUser)
	}
	return out
}

func userSubscriptionEntitiesToService(models []*dbent.UserSubscription) []service.UserSubscription {
	out := make([]service.UserSubscription, 0, len(models))
	for i := range models {
		if s := userSubscriptionEntityToService(models[i]); s != nil {
			out = append(out, *s)
		}
	}
	return out
}

func applyUserSubscriptionEntityToService(dst *service.UserSubscription, src *dbent.UserSubscription) {
	if dst == nil || src == nil {
		return
	}
	dst.ID = src.ID
	dst.CreatedAt = src.CreatedAt
	dst.UpdatedAt = src.UpdatedAt
}
