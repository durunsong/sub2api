package repository

import (
	"context"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/ent/redeemcode"
	"github.com/Wei-Shaw/sub2api/ent/schema/mixins"
	"github.com/Wei-Shaw/sub2api/ent/usersubscription"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// Include deleted subscriptions and every order: even cancelled orders can recover on a late payment callback.
func (r *groupRepository) HasSubscriptions(ctx context.Context, id int64) (bool, error) {
	return groupHasSubscriptionCommitments(ctx, clientFromContext(ctx, r.client), id)
}

func groupHasSubscriptionCommitments(ctx context.Context, client *dbent.Client, id int64) (bool, error) {
	exists, err := client.UserSubscription.Query().Where(usersubscription.GroupIDEQ(id)).Exist(mixins.SkipSoftDelete(ctx))
	if err != nil || exists {
		return exists, err
	}
	exists, err = client.RedeemCode.Query().Where(redeemcode.GroupIDEQ(id), redeemcode.TypeIn(service.RedeemTypeSubscription, service.RedeemTypeResetCard)).Exist(ctx)
	if err != nil || exists {
		return exists, err
	}
	return client.PaymentOrder.Query().Where(paymentorder.SubscriptionGroupIDEQ(id)).Exist(ctx)
}
