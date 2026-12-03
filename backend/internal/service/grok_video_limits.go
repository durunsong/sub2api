package service

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/xai"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

type grokVideoCapabilities struct {
	resolution, seconds, references int
	lastFrame                       bool
}

func grokVideoCapabilitiesForModel(model string, reference bool) (grokVideoCapabilities, bool) {
	id := strings.ToLower(xai.StripGrokProviderPrefix(model))
	id = strings.TrimSuffix(strings.TrimSuffix(id, "-preview"), "-latest")
	switch id {
	case "grok-imagine-video-1.5-lite", "grok-video-1.5-lite":
		if reference {
			return grokVideoCapabilities{}, true
		}
		return grokVideoCapabilities{1080, 15, 0, false}, true
	case xai.DefaultImagineVideo15Model, "grok-video-1.5":
		if reference {
			return grokVideoCapabilities{720, 15, 14, true}, true
		}
		return grokVideoCapabilities{1080, 15, 14, true}, true
	default:
		known := id == xai.DefaultImagineVideoModel || id == "grok-video"
		if reference {
			return grokVideoCapabilities{720, 10, 7, false}, known
		}
		return grokVideoCapabilities{720, 15, 7, false}, known
	}
}

// GrokVideoEffectiveLimits intersects known public, billing and mapped model
// capabilities. Opaque routing aliases add no constraint. If none is known,
// the classic model's limits apply. A pinned last frame selects reference mode.
func GrokVideoEffectiveLimits(reference bool, models ...string) (maxResolution, maxSeconds, maxReferences int, supportsLastFrame bool) {
	effective, _ := grokVideoCapabilitiesForModel("", reference)
	found := false
	for _, model := range models {
		caps, known := grokVideoCapabilitiesForModel(model, reference)
		if !known {
			continue
		}
		if !found {
			effective = caps
			found = true
			continue
		}
		effective.resolution = min(effective.resolution, caps.resolution)
		effective.seconds = min(effective.seconds, caps.seconds)
		effective.references = min(effective.references, caps.references)
		effective.lastFrame = effective.lastFrame && caps.lastFrame
	}
	return effective.resolution, effective.seconds, effective.references, effective.lastFrame
}

// Validate the outgoing JSON against the account's final mapping. Billing's
// fallback for missing historical metadata is unsuitable for admitting a create.
func prepareGrokVideoCreate(body []byte, models ...string) ([]byte, error) {
	invalid := func(reason string) ([]byte, error) { return nil, &GrokMediaInputValidationError{Reason: reason} }
	obj := gjson.ParseBytes(body)
	if !gjson.ValidBytes(body) || !obj.IsObject() {
		return invalid("video create requires a JSON object")
	}
	fields := make(map[string]gjson.Result)
	// An upstream decoder may accept other spellings of these fields. Only
	// forward spellings also understood by routing and the billing snapshot.
	var fieldError string
	obj.ForEach(func(k, v gjson.Result) bool {
		key := k.String()
		canonical := strings.ToLower(key)
		switch canonical {
		case "referenceimages":
			canonical = "reference_images"
		case "referenceaudios":
			canonical = "reference_audios"
		case "lastframe":
			canonical = "last_frame"
		case "model", "duration", "resolution", "image", "reference_images", "reference_audios", "keyframes", "last_frame":
		default:
			return true
		}
		if key != canonical {
			fieldError = "use the video field " + canonical
			return false
		}
		if _, exists := fields[key]; exists {
			fieldError = "duplicate video field: " + canonical
			return false
		}
		fields[key] = v
		return true
	})
	if fieldError != "" {
		return invalid(fieldError)
	}
	for _, field := range []string{"reference_images", "reference_audios", "keyframes"} {
		if v := fields[field]; v.Exists() && v.Type != gjson.Null && !v.IsArray() {
			return invalid(field + " must be an array")
		}
	}
	refs := len(fields["reference_images"].Array())
	voices := len(fields["reference_audios"].Array())
	frames := len(fields["keyframes"].Array())
	pinned := fields["last_frame"].Type != gjson.Null
	reference := refs > 0 || voices > 0 || frames > 0 || pinned
	maxRes, maxSeconds, maxRefs, supportsPins := GrokVideoEffectiveLimits(reference, models...)
	if reference && maxRefs == 0 {
		return invalid("reference video is unsupported for this model")
	}
	if refs > maxRefs {
		return invalid(fmt.Sprintf("a maximum of %d reference images is supported", maxRefs))
	}
	if reference && !supportsPins && (pinned || voices > 0 || frames > 0 || fields["image"].Type != gjson.Null) {
		return invalid("this model supports only reference images in reference mode")
	}
	if voices > 3 || frames > 4 {
		return invalid("reference video supports at most 3 voices and 4 keyframes")
	}
	if v := fields["duration"]; v.Exists() {
		n, err := strconv.Atoi(v.Raw)
		if v.Type != gjson.Number || err != nil || n < 1 || n > maxSeconds {
			return invalid(fmt.Sprintf("duration must be an integer between 1 and %d seconds", maxSeconds))
		}
	}
	if v := fields["resolution"]; v.Exists() {
		tier, ok := LookupVideoBillingResolution(v.String())
		if !ok || (tier == VideoBillingResolution1080P && maxRes < 1080) {
			return invalid(fmt.Sprintf("unsupported resolution for this video mode (maximum %dp)", maxRes))
		}
		if v.Type != gjson.String || v.String() != tier {
			return sjson.SetBytes(body, "resolution", tier)
		}
	}
	return body, nil
}
