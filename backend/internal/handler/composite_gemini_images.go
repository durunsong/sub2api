package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requestmodel"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	_ "golang.org/x/image/webp"
)

// Keep the studio picker and the Images-to-Gemini conversion on the same presets.
type geminiSizePreset struct{ size, tier, ratio string }

var geminiSizePresets = func() []geminiSizePreset {
	var presets []geminiSizePreset
	for i, edge := range []int{1024, 2048, 4096, 8192} {
		tier := []string{"1K", "2K", "4K", "8K"}[i]
		for _, r := range []struct {
			w, h  int
			ratio string
		}{{edge, edge, "1:1"}, {edge, edge * 9 / 16, "16:9"}, {edge * 9 / 16, edge, "9:16"}, {edge, edge * 3 / 4, "4:3"}, {edge * 3 / 4, edge, "3:4"}} {
			presets = append(presets, geminiSizePreset{strconv.Itoa(r.w) + "x" + strconv.Itoa(r.h), tier, r.ratio})
		}
	}
	return presets
}()

func compositeGeminiSize(size string) (tier, ratio string) {
	switch size {
	case "", "auto":
		return "", ""
	case "1K", "2K", "4K", "8K":
		return size, ""
	}
	for _, r := range geminiSizePresets {
		if r.size == size {
			return r.tier, r.ratio
		}
	}
	return "invalid", ""
}
func compositeGeminiStudioSizes(model string) []string {
	var out []string
	for _, r := range geminiSizePresets {
		if service.CompositeGeminiImageSupportsTier(model, r.tier) {
			out = append(out, r.size)
		}
	}
	return out
}

type geminiImageInput struct {
	Model  string `json:"model"`
	Prompt string `json:"prompt"`
	Size   string `json:"size"`
	N      *int   `json:"n"`
	Format string `json:"response_format"`
}

func compositeGeminiImagePayload(model, contentType string, edit bool, body []byte) ([]byte, error) {
	if len(body) > imageStudioMaxBody {
		return nil, errors.New("image request is too large")
	}
	var input geminiImageInput
	var refs [][]byte
	var mimes []string
	media, params, err := mime.ParseMediaType(contentType)
	if err != nil {
		return nil, errors.New("invalid content type")
	}
	if !edit && media == "application/json" {
		d := json.NewDecoder(bytes.NewReader(body))
		d.DisallowUnknownFields()
		if err := d.Decode(&input); err != nil || d.Decode(&struct{}{}) != io.EOF {
			return nil, errors.New("invalid or unsupported image parameters")
		}
	} else if edit && media == "multipart/form-data" {
		reader := multipart.NewReader(bytes.NewReader(body), params["boundary"])
		fields := map[string]bool{}
		for {
			p, e := reader.NextPart()
			if e == io.EOF {
				break
			}
			if e != nil {
				return nil, errors.New("invalid multipart image request")
			}
			name := p.FormName()
			file := name == "image" || name == "image[]"
			limit := int64(64000)
			if file {
				limit = imageStudioMaxImage
				if len(refs) >= 3 {
					return nil, errors.New("too many reference images")
				}
			}
			v, e := io.ReadAll(io.LimitReader(p, limit+1))
			if e != nil || int64(len(v)) > limit {
				return nil, errors.New("image request part too large")
			}
			if file {
				typ := http.DetectContentType(v)
				if typ != "image/png" && typ != "image/jpeg" && typ != "image/webp" {
					return nil, errors.New("unsupported reference image")
				}
				refs = append(refs, v)
				mimes = append(mimes, typ)
				continue
			}
			if fields[name] || p.FileName() != "" {
				return nil, errors.New("invalid image field")
			}
			fields[name] = true
			switch name {
			case "model":
				input.Model = string(v)
			case "prompt":
				input.Prompt = string(v)
			case "size":
				input.Size = string(v)
			case "response_format":
				input.Format = string(v)
			case "n":
				n, e := strconv.Atoi(string(v))
				if e != nil {
					return nil, errors.New("invalid image count")
				}
				input.N = &n
			default:
				return nil, errors.New("unsupported edit parameter")
			}
		}
		if len(refs) == 0 {
			return nil, errors.New("missing reference image")
		}
	} else {
		return nil, errors.New("use JSON for generation and multipart for edits")
	}
	if strings.TrimSpace(input.Model) == "" || (input.N != nil && *input.N != 1) || (input.Format != "" && input.Format != "b64_json") {
		return nil, errors.New("model, n=1 and b64_json output are required")
	}
	tier, ratio := compositeGeminiSize(input.Size)
	caps := studioModel(service.Group{Platform: service.PlatformGemini}, model, "gemini")
	prompt := strings.TrimSpace(input.Prompt)
	if !validImagePrompt(prompt) {
		return nil, errors.New("prompt must contain 1 to 16000 characters")
	}
	return buildGeminiImagePayload(caps, imageStudioGenerateRequest{Prompt: prompt, Size: tier, AspectRatio: ratio}, refs, mimes)
}

// Capture the existing native handler's bounded, non-streaming result. Its
// private headers and provider body must never be copied to the Images client.
type compositeImageCapture struct {
	gin.ResponseWriter
	gateway *OpenAIGatewayHandler
	buf     imageStudioResponseWriter
	allow8K bool
	sizes   []string
	output  []imageStudioImage
}

func (w *compositeImageCapture) Header() http.Header               { return w.buf.Header() }
func (w *compositeImageCapture) WriteHeader(n int)                 { w.buf.WriteHeader(n) }
func (w *compositeImageCapture) Write(p []byte) (int, error)       { return w.buf.Write(p) }
func (w *compositeImageCapture) WriteString(s string) (int, error) { return w.Write([]byte(s)) }
func (w *compositeImageCapture) Status() int {
	if w.buf.status == 0 {
		return 200
	}
	return w.buf.status
}
func (w *compositeImageCapture) Written() bool { return w.buf.status != 0 }
func (w *compositeImageCapture) Size() int {
	if !w.Written() {
		return -1
	}
	return w.buf.body.Len()
}
func (w *compositeImageCapture) WriteHeaderNow() { w.WriteHeader(w.Status()) }
func (w *compositeImageCapture) Flush()          {}
func (w *compositeImageCapture) prepare() bool {
	if w.buf.overflow || w.Status() != 200 {
		return false
	}
	var size string
	out, err := parseImageStudioResponse(w.buf.body.Bytes(), func(data []byte) error {
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		// Only explicit 8K requests reserve space for a larger decoded image.
		maxPixels := 24 << 20
		if w.allow8K {
			maxPixels = 8192 * 8192
		}
		if err != nil || cfg.Height < 1 || cfg.Width < 1 || cfg.Width > maxPixels/cfg.Height {
			return errors.New("invalid output dimensions")
		}
		if _, _, err := image.Decode(bytes.NewReader(data)); err != nil {
			return err
		}
		size = fmt.Sprintf("%dx%d", cfg.Width, cfg.Height)
		return nil
	})
	if err != nil {
		return false
	}
	w.sizes = []string{size}
	w.output = out.Images
	return true
}

func (h *GatewayHandler) CompositeGeminiImages(c *gin.Context, images *OpenAIGatewayHandler) {
	fail := func(status int, msg string) { c.JSON(status, gin.H{"error": gin.H{"message": msg}}) }
	key, ok := middleware.GetAPIKeyFromContext(c)
	model, _ := service.ResolvedUpstreamModelFromContext(c.Request.Context())
	target, _ := service.ResolvedTargetPlatformFromContext(c.Request.Context())
	if !ok || key == nil || key.Group == nil || key.Group.Platform != service.PlatformComposite || target != service.PlatformGemini || !service.IsCompositeGeminiImageModel(model) {
		fail(400, "Unsupported image model or route")
		return
	}
	if !key.Group.AllowImageGeneration {
		fail(400, service.ImageGenerationPermissionMessage())
		return
	}
	body, err := pkghttputil.ReadRequestBodyWithPrealloc(c.Request)
	if err != nil {
		if middleware.RejectRequestBodyReadError(c, "handler.composite_gemini_images", err) {
			return
		}
		fail(http.StatusBadRequest, "Unable to read image request")
		return
	}
	if len(body) > imageStudioMaxBody {
		fail(http.StatusRequestEntityTooLarge, "Image request is too large")
		return
	}
	// Budget multipart input copies, base64 JSON encoder scratch and its final payload
	// before parsing any files. The original preread body is already charged.
	ctx := c.Request.Context()
	reserved := 6*int64(len(body)) + 2048
	if err := pkghttputil.ReserveRequestBodyMemory(ctx, reserved); err != nil {
		middleware.RejectRequestBodyMemoryOverload(c, err)
		return
	}
	defer pkghttputil.ReleaseRequestBodyMemory(ctx, reserved)
	payload, err := compositeGeminiImagePayload(model, c.GetHeader("Content-Type"), strings.HasSuffix(c.Request.URL.Path, "/edits"), body)
	if err != nil {
		fail(400, err.Error())
		return
	}
	tier := gjson.GetBytes(payload, "generationConfig.imageConfig.imageSize").String()
	if tier == service.ImageBillingSize8K {
		// Budget the worst-case 16-bit RGBA decode before starting a paid request.
		const decodeBudget = 8192 * 8192 * 8
		if err := pkghttputil.ReserveRequestBodyMemory(ctx, decodeBudget); err != nil {
			middleware.RejectRequestBodyMemoryOverload(c, err)
			return
		}
		defer pkghttputil.ReleaseRequestBodyMemory(ctx, decodeBudget)
	}
	original, params, req := c.Writer, c.Params, c.Request
	cap := &compositeImageCapture{ResponseWriter: original, gateway: images, allow8K: tier == service.ImageBillingSize8K, buf: imageStudioResponseWriter{header: make(http.Header)}}
	func() {
		defer func() { c.Writer, c.Params, c.Request = original, params, req }()
		ctx := context.WithValue(req.Context(), ctxkey.CompositeGeminiImages, true)
		if tier != "" {
			ctx = context.WithValue(ctx, ctxkey.CompositeGeminiImageTier, tier)
		}
		ctx = context.WithValue(ctx, ctxkey.ForcePlatform, service.PlatformGemini)
		c.Request = req.Clone(ctx)
		requestmodel.ResetRequestBody(c.Request, payload)
		c.Request.Header.Set("Content-Type", "application/json")
		c.Params = gin.Params{{Key: "modelAction", Value: model + ":generateContent"}}
		c.Writer = cap
		h.GeminiV1BetaModels(c)
	}()
	if len(cap.output) == 0 {
		status := cap.Status()
		if status < 400 || status > 599 {
			status = 502
		}
		if retry := cap.Header().Get("Retry-After"); retry != "" {
			if n, e := strconv.Atoi(retry); e == nil && n >= 0 {
				c.Header("Retry-After", strconv.Itoa(n))
			}
		}
		fail(status, "Image request failed; no image was delivered")
		return
	}
	c.JSON(200, gin.H{"created": time.Now().Unix(), "data": cap.output})
}
