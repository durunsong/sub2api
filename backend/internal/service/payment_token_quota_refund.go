package service

import (
	"context"
	"fmt"
	"github.com/shopspring/decimal"
	"strconv"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

func (s *PaymentService) prepareTokenQuotaRefund(ctx context.Context, order *dbent.PaymentOrder, p *RefundPlan, force bool) (bool, *RefundResult) {
	rows, err := s.entClient.QueryContext(ctx, `SELECT g.id,g.user_subscription_id,g.amount,s.token_quota_total,s.token_quota_used,g.voided_at IS NOT NULL FROM subscription_token_grants g JOIN user_subscriptions s ON s.id=g.user_subscription_id WHERE g.source_type=$1 AND g.source_reference=$2`, PurchaseSourcePayment, strconv.FormatInt(order.ID, 10))
	if err != nil {
		return true, &RefundResult{Warning: "cannot inspect token quota grant", Success: false}
	}
	defer rows.Close()
	if !rows.Next() {
		if rows.Err() != nil {
			return true, &RefundResult{Warning: "cannot inspect token quota grant", Success: false}
		}
		return false, nil
	}
	var amount, total, used decimal.Decimal
	var voided bool
	if err = rows.Scan(&p.TokenQuotaGrantID, &p.SubscriptionID, &amount, &total, &used, &voided); err != nil {
		return true, &RefundResult{Warning: "cannot read token quota grant", Success: false}
	}
	p.SubDaysToDeduct = 0
	if !voided {
		if _, needsForce := tokenQuotaRefundAmount(total, used, amount, force); needsForce {
			return true, &RefundResult{Warning: "token quota has been consumed; use force to refund and revoke only its remaining quota", RequireForce: true}
		}
	}
	return true, nil
}

// setTokenQuotaRefund serializes with usage settlement and records the exact
// unspent amount removed, so a failed/pending refund can restore it once.
func (s *PaymentService) setTokenQuotaRefund(ctx context.Context, p *RefundPlan, restore bool) error {
	if p.TokenQuotaGrantID == 0 {
		return nil
	}
	if dbent.TxFromContext(ctx) == nil {
		tx, err := s.entClient.Tx(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		if err = s.setTokenQuotaRefund(dbent.NewTxContext(ctx, tx), p, restore); err != nil {
			return err
		}
		return tx.Commit()
	}
	client := dbent.TxFromContext(ctx).Client()
	// Lock subscription before ledger, matching consumption and grant lock order.
	rows, err := client.QueryContext(ctx, `SELECT token_quota_total,token_quota_used FROM user_subscriptions WHERE id=$1 FOR UPDATE`, p.SubscriptionID)
	if err != nil {
		return err
	}
	var total, used decimal.Decimal
	if !rows.Next() {
		rows.Close()
		return ErrSubscriptionNotFound
	}
	err = rows.Scan(&total, &used)
	rows.Close()
	if err != nil {
		return err
	}
	rows, err = client.QueryContext(ctx, `SELECT amount,refunded_tokens,voided_at IS NOT NULL FROM subscription_token_grants WHERE id=$1 AND user_subscription_id=$2 FOR UPDATE`, p.TokenQuotaGrantID, p.SubscriptionID)
	if err != nil {
		return err
	}
	var grant, removed decimal.Decimal
	var voided bool
	if !rows.Next() {
		rows.Close()
		return fmt.Errorf("token quota grant missing")
	}
	err = rows.Scan(&grant, &removed, &voided)
	rows.Close()
	if err != nil {
		return err
	}
	if restore {
		if !voided {
			return nil
		}
		if _, err = client.ExecContext(ctx, `UPDATE user_subscriptions SET token_quota_total=token_quota_total+$2,updated_at=NOW() WHERE id=$1`, p.SubscriptionID, removed.String()); err != nil {
			return err
		}
		_, err = client.ExecContext(ctx, `UPDATE subscription_token_grants SET voided_at=NULL,refunded_tokens=0 WHERE id=$1`, p.TokenQuotaGrantID)
		return err
	}
	if voided {
		return nil
	}
	removed, requiresForce := tokenQuotaRefundAmount(total, used, grant, p.Force)
	if requiresForce {
		return infraerrors.Conflict("TOKEN_QUOTA_REFUND_REQUIRES_FORCE", "token quota was consumed before refund; retry with force")
	}
	if _, err = client.ExecContext(ctx, `UPDATE user_subscriptions SET token_quota_total=token_quota_total-$2,updated_at=NOW() WHERE id=$1`, p.SubscriptionID, removed.String()); err != nil {
		return err
	}
	_, err = client.ExecContext(ctx, `UPDATE subscription_token_grants SET voided_at=NOW(),refunded_tokens=$2 WHERE id=$1`, p.TokenQuotaGrantID, removed.String())
	return err
}
