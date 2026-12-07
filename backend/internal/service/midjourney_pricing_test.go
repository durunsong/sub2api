//go:build unit

package service

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestMidjourneyPricingQuoteAndSettlement(t *testing.T) {
	const canonical = "Midjourney V7"
	ctx := context.Background()
	for _, tc := range []struct {
		name, public           string
		channel, aliasOverride bool
		noBillingSource        bool
		mode                   BillingMode
		unit                   float64
	}{
		{"canonical group card only", "studio-mj", false, false, false, BillingModePerRequest, .25},
		{"channel card before group size price", canonical, true, false, false, BillingModePerRequest, .25},
		{"aliased channel card before group size price", "studio-mj", true, false, false, BillingModePerRequest, .25},
		{"explicit alias image card wins", "studio-mj", true, true, false, BillingModeImage, .40},
		{"explicit alias image card without channel", "studio-mj", false, true, true, BillingModeImage, .40},
	} {
		for _, platform := range []string{PlatformOpenAI, PlatformComposite} {
			for _, gateway := range []string{"generic", "openai"} {
				t.Run(tc.name+"/"+platform+"/"+gateway, func(t *testing.T) {
					gid := int64(77)
					requestPrice, flat, aliasPrice := .25, .10, .40
					group := &Group{ID: gid, Platform: platform, Hydrated: true, Status: StatusActive, RateMultiplier: 3, ImageCountBilling: true, ImagePrice1K: &flat}
					card := ChannelModelPricing{Models: []string{canonical}, BillingMode: BillingModePerRequest, PerRequestPrice: &requestPrice}
					cache := newEmptyChannelCache()
					cache.loadedAt = time.Now()
					if tc.channel {
						cache.pricingByGroupModel[channelModelKey{groupID: gid, model: strings.ToLower(canonical)}] = &card
						cache.channelByGroupID[gid] = &Channel{ID: gid, Status: StatusActive}
					} else {
						group.ModelPricing = []ChannelModelPricing{card}
					}
					if tc.aliasOverride {
						group.ModelPricing = append(group.ModelPricing, ChannelModelPricing{Models: []string{tc.public}, BillingMode: BillingModeImage, PerRequestPrice: &aliasPrice})
					}
					channels := &ChannelService{}
					channels.cache.Store(cache)
					billing := NewBillingService(&config.Config{}, nil)
					resolver := NewModelPricingResolver(channels, billing)
					quote := (&GatewayService{billingService: billing, resolver: resolver}).ImageStudioPricing(ctx, 0, group, tc.public, canonical)
					usage := &openAIRecordUsageLogRepoStub{inserted: true}
					users := &openAIRecordUsageUserRepoStub{}
					subs := &openAIRecordUsageSubRepoStub{}
					key := &APIKey{ID: 10, GroupID: &gid, Group: group}
					user := &User{ID: 20}
					account := &Account{ID: 30, Type: AccountTypeAPIKey, Platform: PlatformOpenAI}
					sizes := []string{"1024x1024", "1024x1024", "1024x1024", "1024x1024"}
					fields := ChannelUsageFields{OriginalModel: tc.public, ChannelMappedModel: tc.public, BillingModelSource: BillingModelSourceRequested}
					if tc.noBillingSource {
						fields.BillingModelSource = ""
					}
					if gateway == "openai" {
						s := newOpenAIRecordUsageServiceForTest(usage, users, subs, nil)
						s.resolver = resolver
						require.NoError(t, s.RecordUsage(ctx, &OpenAIRecordUsageInput{
							Result: &OpenAIForwardResult{
								RequestID: "mj", Model: tc.public, UpstreamModel: canonical,
								ImageEndpoint: true, ImageCount: len(sizes), ImageOutputSizes: sizes,
							},
							APIKey: key, User: user, Account: account, ChannelUsageFields: fields,
						}))
					} else {
						s := newGatewayRecordUsageServiceForTest(usage, users, subs)
						s.resolver = resolver
						require.NoError(t, s.RecordUsage(ctx, &RecordUsageInput{
							Result: &ForwardResult{
								RequestID: "mj", Model: tc.public, UpstreamModel: canonical,
								ImageEndpoint: true, ImageCount: len(sizes), ImageOutputSizes: sizes,
							},
							APIKey: key, User: user, Account: account, ChannelUsageFields: fields,
						}))
					}
					units := 1
					if tc.mode == BillingModeImage {
						units = 4
					}
					want := tc.unit * float64(units)
					require.NotNil(t, usage.lastLog)
					require.InDelta(t, want*3, users.lastAmount, 1e-12)
					require.InDelta(t, want, usage.lastLog.TotalCost, 1e-12)
					require.InDelta(t, want*3, usage.lastLog.ActualCost, 1e-12)
					require.Equal(t, 4, usage.lastLog.ImageCount)
					require.Equal(t, string(tc.mode), optionalStringValue(usage.lastLog.BillingMode))
					require.Equal(t, string(tc.mode), quote.Mode)
					for _, price := range []*float64{quote.ImagePrice1K, quote.ImagePrice2K, quote.ImagePrice4K} {
						require.NotNil(t, price)
						require.InDelta(t, tc.unit*3, *price, 1e-12)
					}
				})
			}
		}
	}
}
