package service

import (
	"context"
	"errors"
	"math"
	"strings"

	"github.com/shopspring/decimal"
	"github.com/tidwall/gjson"
)

var ErrTokenQuotaModelUnavailable = errors.New("model is not configured for this token subscription")
var ErrTokenQuotaBillingUnavailable = errors.New("token subscription requires atomic usage billing")

// CheckTokenSubscriptionEligibility is the per-turn quota check without charging RPM again.
func (s *BillingCacheService) CheckTokenSubscriptionEligibility(ctx context.Context, userID int64, group *Group, subscription *UserSubscription) error {
	return s.checkSubscriptionEligibility(ctx, userID, group, subscription)
}

// TokenQuotaTextRequestSupported excludes requests whose charges are not text tokens.
func TokenQuotaTextRequestSupported(path string, body []byte) bool {
	textEndpoint := strings.HasSuffix(path, "/messages") || strings.HasSuffix(path, "/messages/count_tokens") ||
		strings.HasSuffix(path, "/responses") || strings.HasSuffix(path, "/responses/compact") || strings.HasSuffix(path, "/systemone") || strings.HasSuffix(path, "/chat/completions") ||
		strings.HasSuffix(path, "/completions") || strings.HasSuffix(path, "/embeddings") ||
		strings.HasSuffix(path, ":generateContent") || strings.HasSuffix(path, ":streamGenerateContent") || strings.HasSuffix(path, ":countTokens")
	if !textEndpoint {
		return false
	}
	if len(body) == 0 {
		return true
	}
	allowed := true
	geminiEndpoint := strings.HasSuffix(path, ":generateContent") || strings.HasSuffix(path, ":streamGenerateContent") || strings.HasSuffix(path, ":countTokens")
	var visit func(gjson.Result)
	visit = func(value gjson.Result) {
		if !value.IsObject() && !value.IsArray() {
			return
		}
		value.ForEach(func(key, child gjson.Result) bool {
			switch strings.ToLower(key.String()) {
			case "tools":
				child.ForEach(func(_, tool gjson.Result) bool {
					tool.ForEach(func(k, v gjson.Result) bool {
						name := strings.ToLower(k.String())
						if geminiEndpoint && name != "functiondeclarations" && name != "function_declarations" {
							allowed = false
						}
						if name == "type" && v.String() != "" && v.String() != "function" && v.String() != "custom" {
							allowed = false
						}
						if name == "googlesearch" || name == "google_search" || name == "google_search_retrieval" || name == "codeexecution" || name == "code_execution" {
							allowed = false
						}
						return allowed
					})
					return allowed
				})
			case "modalities", "responsemodalities", "response_modalities":
				child.ForEach(func(_, modality gjson.Result) bool {
					if !strings.EqualFold(modality.String(), "text") {
						allowed = false
					}
					return allowed
				})
			case "web_search_options", "search_parameters", "search_settings", "imageconfig", "image_config":
				if child.Type != gjson.Null {
					allowed = false
				}
			case "generationconfig", "generation_config", "session", "response":
				visit(child)
			}
			return allowed
		})
	}
	visit(gjson.ParseBytes(body))
	return allowed
}

type tokenQuotaSnapshotKey struct{}
type tokenQuotaSnapshot struct {
	groupID    int64
	model      string
	multiplier float64
}

func HasTokenQuotaBillingContext(ctx context.Context) bool {
	if ctx == nil {
		return false
	}
	_, ok := ctx.Value(tokenQuotaSnapshotKey{}).(tokenQuotaSnapshot)
	return ok
}

// WithTokenQuotaModel freezes the public model's multiplier before forwarding.
func WithTokenQuotaModel(ctx context.Context, group *Group, model string) (context.Context, error) {
	if group == nil || !group.TokenQuota.Enabled {
		return ctx, nil
	}
	model = strings.TrimSpace(model)
	multiplier, ok := group.TokenQuota.ModelMultipliers[model]
	if !ok || math.IsNaN(multiplier) || math.IsInf(multiplier, 0) || multiplier < .000001 || multiplier > 1000000 {
		return ctx, ErrTokenQuotaModelUnavailable
	}
	return context.WithValue(ctx, tokenQuotaSnapshotKey{}, tokenQuotaSnapshot{group.ID, model, multiplier}), nil
}

// CopyTokenQuotaBillingContext retains only the scalar billing snapshot in workers.
func CopyTokenQuotaBillingContext(parent, base context.Context) context.Context {
	if parent != nil {
		if snapshot, ok := parent.Value(tokenQuotaSnapshotKey{}).(tokenQuotaSnapshot); ok {
			return context.WithValue(base, tokenQuotaSnapshotKey{}, snapshot)
		}
	}
	return base
}

func subscriptionTokenDebit(ctx context.Context, usage *UsageLog, p *postUsageBillingParams) (float64, error) {
	if p == nil || !p.IsSubscriptionBill || p.APIKey == nil || p.APIKey.Group == nil || !p.APIKey.Group.TokenQuota.Enabled {
		return 0, nil
	}
	if p.Subscription == nil || usage == nil {
		return 0, ErrTokenQuotaBillingUnavailable
	}
	group := p.APIKey.Group
	snapshot, ok := ctx.Value(tokenQuotaSnapshotKey{}).(tokenQuotaSnapshot)
	if !ok || snapshot.groupID != group.ID {
		model := usage.RequestedModel
		if model == "" {
			model = usage.Model
		}
		var err error
		ctx, err = WithTokenQuotaModel(ctx, group, model)
		if err != nil {
			return 0, err
		}
		snapshot = ctx.Value(tokenQuotaSnapshotKey{}).(tokenQuotaSnapshot)
	}
	if p.Tokens < 0 {
		return 0, errors.New("negative subscription token usage")
	}
	debit := decimal.NewFromInt(p.Tokens).Div(decimal.NewFromFloat(snapshot.multiplier)).RoundCeil(8)
	return debit.InexactFloat64(), nil
}
