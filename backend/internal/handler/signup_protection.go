package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/pkg/signupguard"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"net/http"
	"strings"
)

// Attach signals only on potential registration paths. OAuth may resolve to an
// existing account; never deny or count that account in this middleware.
func (h *AuthHandler) SignupContext(c *gin.Context) {
	if h == nil || h.settingSvc == nil || h.cfg == nil {
		return
	}
	path := c.FullPath()
	check := strings.HasSuffix(path, "/registration-check")
	attempt := strings.Contains(path, "/auth/register") || strings.HasSuffix(path, "/complete-registration") || strings.HasSuffix(path, "/create-account")
	db := h.settingSvc.SignupDB()
	if db == nil {
		return
	}
	ctx := c.Request.Context()
	p, err := h.settingSvc.SignupPolicy(ctx)
	if err != nil {
		p = signupguard.Default()
	}
	if !p.Enabled {
		if check {
			c.Request = c.Request.WithContext(signupguard.With(ctx, &signupguard.Session{Policy: p, Store: db}))
		}
		return
	}
	ip, _ := service.RegistrationIP(ctx)
	raw, _ := c.Cookie(signupguard.Cookie)
	browser, next := signupguard.Browser(h.cfg.JWT.Secret, raw)
	cookie := func(name, value string, age int) {
		c.SetSameSite(http.SameSiteLaxMode)
		c.SetCookie(name, value, age, strings.Split(path, "/auth/")[0]+"/auth", "", isRequestHTTPS(c), true)
	}
	if next != "" {
		cookie(signupguard.Cookie, next, 30*86400)
	}
	device, _ := c.Cookie(signupguard.Cookie + "_hint")
	if check {
		var body struct {
			Hint string `json:"hint"`
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024)
		if c.ShouldBindJSON(&body) == nil {
			device = body.Hint
		} else {
			device = ""
		}
		if signupguard.IsDigest(device) {
			cookie(signupguard.Cookie+"_hint", device, 1800)
		} else {
			cookie(signupguard.Cookie+"_hint", "", -1)
		}
	}
	if !signupguard.IsDigest(device) {
		device = ""
	}
	s := &signupguard.Session{IP: signupguard.IPHash(ip), Browser: browser, Device: signupguard.Digest(device), Unusual: c.Request.UserAgent() == "" || c.Request.Referer() == "", Store: db}
	s.Policy = p
	c.Request = c.Request.WithContext(signupguard.With(ctx, s))
	if err == nil && attempt && p.Enabled && p.Burst.Enabled && s.Browser != "" {
		s.Attempt = s.Event(ctx, db, nil, "attempt", signupguard.Decision{}) == nil
	}
	defer s.Finish(ctx)
	c.Next()
}
func (h *AuthHandler) RegistrationCheck(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	ctx := c.Request.Context()
	s := signupguard.From(ctx)
	if s == nil || !s.Policy.Valid() {
		response.ErrorFrom(c, service.ErrRegistrationUnavailable)
		return
	}
	required := s.Policy.Captcha == "all"
	if s.Policy.Captcha == "smart" && s.Policy.Enabled && s.Policy.Mode != "observe" {
		d, err := s.Evaluate(ctx, s.Store)
		if err != nil {
			response.ErrorFrom(c, service.ErrRegistrationUnavailable)
			return
		}
		// Resending a code requires a fresh challenge, even if the previous code has a proof.
		required = d.Action == "verify" && (c.Query("scene") == "issue" || !s.Approved(ctx))
	}
	response.Success(c, gin.H{"required": required})
}
