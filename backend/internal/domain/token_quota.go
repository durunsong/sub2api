package domain

// TokenQuotaConfig expresses model tokens per baseline token; the baseline has multiplier 1.
type TokenQuotaConfig struct {
	Enabled          bool               `json:"enabled"`
	TotalTokens      int64              `json:"total_tokens"`
	BaseModel        string             `json:"base_model"`
	ModelMultipliers map[string]float64 `json:"model_multipliers"`
}
