package service

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestRechargeCampaignEntitlement(t *testing.T) {
	c := NewRechargeCampaign()
	require.False(t, c.Enabled)
	require.Equal(t, "累计充值礼", c.Name)
	require.True(t, c.Start.After(time.Now()))
	require.Zero(t, c.Start.Hour())
	_, offset := c.Start.Zone()
	require.Equal(t, 8*3600, offset)
	require.EqualValues(t, 0, c.Entitlement(1999))
	require.EqualValues(t, 2500, c.Entitlement(2000))
	require.EqualValues(t, 6500, c.Entitlement(6000)-c.Entitlement(2000))
	require.EqualValues(t, 94000, c.Entitlement(50000))
	require.EqualValues(t, 100000, c.Entitlement(150000)-c.Entitlement(50000))
	require.EqualValues(t, 194000, c.Entitlement(300000))
	require.True(t, c.InWindow(c.Start))
	require.False(t, c.InWindow(c.End))
	require.False(t, c.InWindow(c.Start.Add(-time.Second)))
	c.Enabled = true
	require.Error(t, c.validate())
	c.Groups = []int64{1}
	c.Budget = 20000
	require.NoError(t, c.validate())
	badCopy := c
	badCopy.StartLabel = "这个倒计时的标题长度超过了十六个文字"
	require.Error(t, badCopy.validate())
	badCopy = c
	badCopy.Title = badCopy.Progress
	require.Error(t, badCopy.validate())
	badCopy = c
	badCopy.Action = "  "
	require.Error(t, badCopy.validate())
	c.Tiers[1].Gift = 1
	require.Error(t, c.validate())
}

func TestCampaignTextOnly(t *testing.T) {
	id := int64(7)
	group := &Group{ID: id, SubscriptionType: SubscriptionTypeStandard}
	log := &UsageLog{Model: "gpt-5", GroupID: &id, InputTokens: 10}
	require.Equal(t, id, campaignTextGroup(log, group))
	log.ImageOutputTokens = 1
	require.Zero(t, campaignTextGroup(log, group))
	log.ImageOutputTokens = 0
	video := "/v1/videos"
	log.UpstreamEndpoint = &video
	require.Zero(t, campaignTextGroup(log, group))
	log.UpstreamEndpoint = nil
	log.Model = "gemini-image"
	require.Zero(t, campaignTextGroup(log, group))
	log.Model = "claude"
	group.TokenQuota.Enabled = true
	require.Zero(t, campaignTextGroup(log, group))
	group.TokenQuota.Enabled = false
	group.SubscriptionType = SubscriptionTypeSubscription
	require.Zero(t, campaignTextGroup(log, group))
}
