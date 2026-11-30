package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/group"
	"github.com/Wei-Shaw/sub2api/ent/user"
	"github.com/Wei-Shaw/sub2api/ent/usersubscription"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// GrantTokenQuota serializes first purchase and repurchase by user/group,
// then uses the same subscription row lock as billing and refunds.
func (r *userSubscriptionRepository) GrantTokenQuota(ctx context.Context, input *service.AssignSubscriptionInput, source service.PurchaseSource) (sub *service.UserSubscription, reused bool, err error) {
	if input == nil || input.TokenQuotaAmount <= 0 || input.TokenQuotaAmount > 1000000000000 || source.Type == "" || source.Reference == "" {
		return nil, false, service.ErrSubscriptionNilInput
	}
	if dbent.TxFromContext(ctx) == nil {
		tx, e := r.client.Tx(ctx)
		if e != nil {
			return nil, false, e
		}
		defer tx.Rollback()
		sub, reused, err = r.GrantTokenQuota(dbent.NewTxContext(ctx, tx), input, source)
		if err != nil {
			return nil, false, err
		}
		if err = tx.Commit(); err != nil {
			return nil, false, err
		}
		return sub, reused, nil
	}
	client := clientFromContext(ctx, r.client)
	// Group configuration updates use FOR UPDATE, preventing mode changes during first grant.
	g, e := client.Group.Query().Where(group.IDEQ(input.GroupID)).ForShare().Only(ctx)
	if e != nil {
		return nil, false, e
	}
	if !g.TokenQuota.Enabled {
		return nil, false, service.ErrGroupNotSubscriptionType
	}
	// An advisory lock serializes first grants without locking the wallet row.
	// Batch billing locks subscriptions before wallets; taking a user FOR UPDATE
	// here would invert that order and deadlock a concurrent top-up.
	if _, e = client.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('subscription-token-grant:' || $1::text || ':' || $2::text, 0))`, input.UserID, input.GroupID); e != nil {
		return nil, false, e
	}
	if _, e = client.User.Query().Where(user.IDEQ(input.UserID)).Only(ctx); e != nil {
		return nil, false, e
	}
	entity, e := client.UserSubscription.Query().Where(usersubscription.UserIDEQ(input.UserID), usersubscription.GroupIDEQ(input.GroupID)).ForUpdate().Only(ctx)
	reused = e == nil
	if e != nil && !dbent.IsNotFound(e) {
		return nil, false, e
	}
	if dbent.IsNotFound(e) {
		now := time.Now()
		b := client.UserSubscription.Create().SetUserID(input.UserID).SetGroupID(input.GroupID).SetStartsAt(now).SetExpiresAt(service.MaxExpiresAt).SetStatus(service.SubscriptionStatusActive).SetTokenQuotaEnabled(true).SetAssignedAt(now).SetNotes(input.Notes)
		if input.AssignedBy > 0 {
			b.SetAssignedBy(input.AssignedBy)
		}
		entity, e = b.Save(ctx)
		if e != nil {
			return nil, false, e
		}
	}
	if !entity.TokenQuotaEnabled {
		return nil, false, service.ErrSubscriptionAssignConflict
	}
	if entity.Status != service.SubscriptionStatusActive {
		return nil, false, service.ErrSubscriptionSuspended
	}
	// The unique source claim and balance increment are one transaction. A replay
	// compares entitlement identity and returns without changing any later usage.
	rows, e := client.QueryContext(ctx, `INSERT INTO subscription_token_grants(user_subscription_id,amount,source_type,source_reference) VALUES($1,$2,$3,$4) ON CONFLICT(source_type,source_reference) DO NOTHING RETURNING id`, entity.ID, input.TokenQuotaAmount, source.Type, source.Reference)
	if e != nil {
		return nil, false, e
	}
	inserted := rows.Next()
	if inserted {
		var id int64
		e = rows.Scan(&id)
	}
	rowErr := rows.Err()
	rows.Close()
	if e != nil {
		return nil, false, e
	}
	if rowErr != nil {
		return nil, false, rowErr
	}
	if inserted {
		result, e := client.ExecContext(ctx, `UPDATE user_subscriptions SET token_quota_total=token_quota_total+$2, updated_at=NOW() WHERE id=$1 AND token_quota_total+$2 <= 1000000000000000`, entity.ID, input.TokenQuotaAmount)
		if e != nil {
			return nil, false, e
		}
		n, e := result.RowsAffected()
		if e != nil {
			return nil, false, e
		}
		if n != 1 {
			return nil, false, fmt.Errorf("token quota total exceeds supported maximum")
		}
	} else {
		rows, e = client.QueryContext(ctx, `SELECT user_subscription_id FROM subscription_token_grants WHERE source_type=$1 AND source_reference=$2`, source.Type, source.Reference)
		if e != nil {
			return nil, false, e
		}
		var id int64
		if !rows.Next() {
			rows.Close()
			return nil, false, errors.New("token grant claim missing")
		}
		e = rows.Scan(&id)
		rows.Close()
		if e != nil {
			return nil, false, e
		}
		if id != entity.ID {
			return nil, false, service.ErrSubscriptionAssignConflict
		}
	}
	sub, err = r.GetByID(ctx, entity.ID)
	return sub, reused, err
}
