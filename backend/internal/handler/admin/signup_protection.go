package admin

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/pkg/signupguard"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
	"strconv"
	"strings"
)

func (h *IPBanHandler) SignupEvents(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	ctx := c.Request.Context()
	db := signupguard.Database(h.settings)
	if db == nil {
		response.BadRequest(c, "Registration store unavailable")
		return
	}
	tab := c.Query("tab")
	if tab == "allowlist" {
		items, e := signupguard.Exceptions(ctx, db)
		if e != nil {
			response.ErrorFrom(c, e)
			return
		}
		response.Success(c, gin.H{"items": items})
		return
	}
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	filter := strings.TrimSpace(c.Query("filter"))
	if page < 1 || page > 100000 || len(filter) > 320 {
		response.BadRequest(c, "Invalid page or filter")
		return
	}
	if digest := signupguard.IPHash(filter); digest != "" {
		filter = digest
	}
	settings, err := h.settings.GetMultiple(ctx, []string{signupguard.Key})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	items, e := signupguard.Events(ctx, db, tab, filter, page, signupguard.Parse(settings[signupguard.Key]).FastKey)
	if e != nil {
		response.ErrorFrom(c, e)
		return
	}
	more := len(items) > 25
	if more {
		items = items[:25]
	}
	response.Success(c, gin.H{"items": items, "more": more})
}
func (h *IPBanHandler) SignupException(c *gin.Context) {
	var req struct {
		signupguard.Exception
		Remove bool `json:"remove"`
	}
	db := signupguard.Database(h.settings)
	if db == nil || c.ShouldBindJSON(&req) != nil {
		response.BadRequest(c, "Invalid exception")
		return
	}
	if err := signupguard.SetException(c.Request.Context(), db, req.Exception, req.Remove); err != nil {
		response.BadRequest(c, "Invalid registration exception or expiration")
		return
	}
	middleware.SetAuditAction(c, "admin.signup.exception")
	middleware.SetAuditExtra(c, map[string]any{"kind": req.Kind, "removed": req.Remove})
	response.Success(c, gin.H{"saved": true})
}
