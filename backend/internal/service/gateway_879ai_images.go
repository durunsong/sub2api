package service

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

// Safe relay category: never include the returned URL, prompt or provider message.
const ImageResultUnavailableCode = "image_result_unavailable"
const ImageUpstreamHTTPErrorCode = "image_upstream_http_error"
const ImageTransportErrorCode = "image_transport_error"

func writeImageResultUnavailable(c *gin.Context) {
	c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"code": ImageResultUnavailableCode, "message": "Image output could not be retrieved or decoded"}})
}

// These exact gateway IDs use Images API only, never GPT Responses conversion.
func Is879AIImageModel(model string) bool {
	switch strings.TrimSpace(model) {
	case "Midjourney V7", "Midjourney V8.2", "Nano Banana", "Nano Banana 2", "Nano Banana 2.1", "Nano Banana 2.1 4K", "Nano Banana Pro", "Seedream 5.0 Pro", "Seedream 5.5":
		return true
	default:
		return false
	}
}

// Check the actual account target, after both channel and account mappings.
func canForward879AIImageTarget(account *Account, target string) bool {
	if !Is879AIImageModel(target) {
		return true
	}
	if !account.IsOpenAIApiKey() {
		return false
	}
	base, err := url.Parse(strings.TrimSpace(account.GetCredential("base_url")))
	return err == nil && (base.Scheme == "https" || base.Scheme == "http") && base.Hostname() != "" &&
		!strings.EqualFold(strings.TrimSuffix(base.Hostname(), "."), "api.openai.com")
}

type imagesForwardModelKey struct{}

func eligibleForImagesForwardModel(ctx context.Context, account *Account) bool {
	model, ok := ctx.Value(imagesForwardModelKey{}).(string)
	return !ok || canForward879AIImageTarget(account, account.GetMappedModel(model))
}

func validate879AIImagesRequest(req *OpenAIImagesRequest) error {
	if req.Stream || req.HasMask || req.HasNativeOptions {
		return fmt.Errorf("gateway images do not support streaming, masks or native GPT options")
	}
	if req.IsEdits() && !req.Multipart {
		return fmt.Errorf("gateway image edits require multipart uploads")
	}
	if req.ResponseFormat != "" && req.ResponseFormat != "url" && req.ResponseFormat != "b64_json" {
		return fmt.Errorf("unsupported gateway image response format")
	}
	allowed := map[string]bool{"model": true, "prompt": true, "n": true, "size": true, "response_format": true}
	seen := map[string]bool{}
	if !req.Multipart {
		valid := true
		gjson.ParseBytes(req.Body).ForEach(func(k, v gjson.Result) bool {
			name := k.String()
			valid = allowed[name] && !seen[name]
			seen[name] = true
			return valid
		})
		if !valid {
			return fmt.Errorf("unsupported or duplicate gateway image field")
		}
		return nil
	}
	for _, upload := range req.Uploads {
		if !isBackfillImageContent(upload.Data) {
			return fmt.Errorf("gateway references must contain image bytes")
		}
	}
	_, params, err := mime.ParseMediaType(req.ContentType)
	if err != nil {
		return err
	}
	reader := multipart.NewReader(bytes.NewReader(req.Body), params["boundary"])
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		name, file := part.FormName(), part.FileName() != ""
		_ = part.Close()
		if req.IsEdits() && (name == "image" || name == "image[]") && file {
			continue
		}
		if file || !allowed[name] || seen[name] {
			return fmt.Errorf("unsupported or duplicate gateway image field")
		}
		seen[name] = true
	}
}

// Midjourney returns a set of images for one paid request. Preserve output counts
// everywhere else, including image-mode price cards and usage logs.
func midjourneyRequestBilling(model, upstreamModel string, resolved *ResolvedPricing) bool {
	if strings.TrimSpace(upstreamModel) != "" {
		model = upstreamModel
	}
	return resolved != nil && resolved.Mode == BillingModePerRequest && isMidjourneyBillingModel(model)
}

func imageBillingRequestCount(model, upstreamModel string, count int, resolved *ResolvedPricing) int {
	if count > 0 && midjourneyRequestBilling(model, upstreamModel, resolved) {
		return 1
	}
	return count
}
