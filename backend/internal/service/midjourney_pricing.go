package service

import "context"

func isMidjourneyBillingModel(model string) bool {
	return model == "Midjourney V7" || model == "Midjourney V8.2"
}

// An explicitly priced alias keeps its unit. Otherwise a Midjourney request card
// on the actual upstream model applies to both the studio quote and settlement.
func midjourneyBillingModel(ctx context.Context, key *APIKey, selected, upstream string, resolve func(context.Context, string, *APIKey) *ResolvedPricing) string {
	if selected == upstream || !isMidjourneyBillingModel(upstream) || resolve(ctx, selected, key) != nil {
		return selected
	}
	if card := resolve(ctx, upstream, key); card != nil && card.Mode == BillingModePerRequest {
		return upstream
	}
	return selected
}
