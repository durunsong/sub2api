package repository

import (
	"context"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/group"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// Hold the group lock until issuance commits so changing mode cannot reinterpret a sold code.
func snapshotSubscriptionRedeemCode(ctx context.Context, client *dbent.Client, code *service.RedeemCode) error {
	if code.Type != service.RedeemTypeSubscription {
		return nil
	}
	if code.GroupID == nil {
		return infraerrors.BadRequest("REDEEM_CODE_INVALID", "subscription redeem code requires a group")
	}
	g, err := client.Group.Query().Where(group.IDEQ(*code.GroupID)).ForShare().Only(ctx)
	if err != nil {
		return err
	}
	if g.SubscriptionType != service.SubscriptionTypeSubscription {
		return service.ErrGroupNotSubscriptionType
	}
	if g.TokenQuota.Enabled {
		if code.ValidityDays < 0 {
			return service.ErrTokenQuotaOperation
		}
		if g.TokenQuota.TotalTokens < 1 || g.TokenQuota.TotalTokens > 1000000000000 {
			return infraerrors.BadRequest("INVALID_TOKEN_QUOTA", "invalid token quota pack size")
		}
		code.Value = float64(g.TokenQuota.TotalTokens)
		code.ValidityDays = 0
	} else if code.ValidityDays == 0 {
		return infraerrors.BadRequest("REDEEM_CODE_INVALID", "validity_days must not be zero for subscription type")
	}
	code.Group = groupEntityToService(g)
	return nil
}
