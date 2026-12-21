package service

import "strings"

func plazaModelType(name string) string {
	switch {
	case strings.EqualFold(name, VideoPriceFamilyMuseVideo), isGrokVideoBillingModel(name), CanonicalGrokImagineVideoPriceFamily(name) != "":
		return "video"
	case isOpenAIImageGenerationModel(name), isGeminiCompatibleImageModel(name), IsMuseImageModel(name), Is879AIImageModel(name), strings.HasPrefix(strings.ToLower(name), "dall-e-"):
		return "image"
	default:
		return "text"
	}
}

func plazaTierPrice(p *ChannelModelPricing, label string) *float64 {
	if price := plazaExplicitTierPrice(p, label); price != nil || p == nil {
		return price
	}
	return p.PerRequestPrice
}

func plazaExplicitTierPrice(p *ChannelModelPricing, label string) *float64 {
	if p == nil {
		return nil
	}
	for _, iv := range p.Intervals {
		if iv.TierLabel == label && iv.PerRequestPrice != nil {
			return iv.PerRequestPrice
		}
	}
	return nil
}

func (m *PlazaModel) addOfficialTier(label string, price float64) {
	if m.OfficialPricing == nil {
		m.OfficialPricing = &PlazaOfficialPricing{}
	}
	m.OfficialPricing.Intervals = append(m.OfficialPricing.Intervals, PricingInterval{TierLabel: label, PerRequestPrice: &price})
}

// Classification is independent of price disclosure and of the settlement unit.
// In particular, a token-priced image model must not be quoted per image.
func (s *ModelPlazaService) fillPlazaMedia(m *PlazaModel, g *Group, groupCard bool) bool {
	kind := plazaModelType(m.Name)
	if kind != "text" || m.ModelType == "" {
		m.ModelType = kind
	}
	var mode BillingMode
	if m.Pricing != nil {
		mode = m.Pricing.BillingMode
	}
	if mode == BillingModeVideo {
		m.ModelType = "video"
	} else if mode == BillingModeImage && m.ModelType != "video" {
		m.ModelType = "image"
	}
	var base float64
	if s.pricingService != nil && m.ModelType != "video" {
		if entry := s.pricingService.GetIdentifiedModelPricing(m.Name); entry != nil {
			base = entry.OutputCostPerImage
			if base > 0 || entry.Mode == "image_generation" {
				m.ModelType = "image"
			}
		}
	}
	m.BillingUnit = "token"
	muse := strings.EqualFold(m.Name, VideoPriceFamilyMuseVideo)
	if m.ModelType == "image" && g.ImageCountBilling && mode == BillingModeToken {
		m.Pricing = nil
		groupCard = false
		mode = ""
	}
	if !muse && (mode == BillingModeToken || (mode == "" && m.ModelType == "text")) {
		return false
	}
	m.BillingUnit = "request"
	if m.ModelType == "video" {
		fillPlazaVideo(m, g, groupCard, muse)
	} else if m.ModelType == "image" && !(mode == BillingModePerRequest && isMidjourneyBillingModel(m.Name)) {
		m.BillingUnit = "image"
		if !groupCard {
			p := &ChannelModelPricing{BillingMode: BillingModeImage}
			if m.Pricing != nil {
				*p = *m.Pricing
				p.BillingMode = BillingModeImage
			}
			m.Pricing = plazaImageDisplayPricing(p, g)
			if m.Pricing.PerRequestPrice == nil && len(m.Pricing.Intervals) == 0 {
				m.Pricing = nil
			}
		}
		if isGeminiNanoBanana3Model(m.Name) {
			for _, label := range []string{"1K", "2K", "4K", "8K"} {
				if label == ImageBillingSize8K && plazaExplicitTierPrice(m.Pricing, label) == nil {
					continue
				}
				price, _ := getDefaultGeminiNanoBanana3ImagePrice(m.Name, label)
				m.addOfficialTier(label, price)
			}
		}
		for _, label := range []string{"1K", "2K"} {
			if price, ok := getDefaultGrokImagineImagePrice(m.Name, label); ok {
				m.addOfficialTier(label, price)
			}
		}
		if m.OfficialPricing == nil && base > 0 {
			m.addOfficialTier("1K", base)
		}
	}
	return true
}

func fillPlazaVideo(m *PlazaModel, g *Group, groupCard, muse bool) {
	family := CanonicalGrokImagineVideoPriceFamily(m.Name)
	if muse {
		family = VideoPriceFamilyMuseVideo
	}
	byRequest := !muse && m.Pricing != nil && m.Pricing.BillingMode != BillingModeVideo
	if !byRequest {
		m.BillingUnit = "second"
	}
	// For unknown capabilities, keep only the configured card.
	if family == "" {
		return
	}
	maxHeight, _, _, _ := GrokVideoEffectiveLimits(false, m.Name)
	labels := []string{VideoBillingResolution480P, VideoBillingResolution720P}
	if muse || maxHeight >= 1080 {
		labels = append(labels, VideoBillingResolution1080P)
	}
	result := &ChannelModelPricing{BillingMode: BillingModeVideo}
	if m.Pricing != nil && !muse {
		result.ReasoningEffortMultipliers = m.Pricing.ReasoningEffortMultipliers
	}
	for _, label := range labels {
		price := g.GetVideoPriceForModel(family, label)
		// Group video cards take precedence. Otherwise group resolution overrides
		// are per second, even when the channel charges per request for other sizes.
		if !muse && (price == nil || (groupCard && !byRequest)) {
			price = plazaTierPrice(m.Pricing, label)
			if byRequest && price != nil {
				m.RequestTiers = append(m.RequestTiers, label)
			}
			if price == nil && m.Pricing == nil {
				if fallback, ok := getDefaultGrokImagineVideoPrice(family, label); ok {
					price = &fallback
				}
			}
		}
		if price != nil {
			result.Intervals = append(result.Intervals, PricingInterval{TierLabel: label, PerRequestPrice: price})
		}
	}
	m.Pricing = nil
	if len(result.Intervals) > 0 {
		m.Pricing = result
	}
	if byRequest && len(m.RequestTiers) == len(result.Intervals) {
		m.RequestTiers = nil
		result.BillingMode = BillingModePerRequest
		return
	}
	m.BillingUnit = "second"
	for _, label := range labels {
		if official, ok := getDefaultGrokImagineVideoPrice(family, label); ok {
			m.addOfficialTier(label, official)
		}
	}
}
