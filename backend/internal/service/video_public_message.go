package service

import (
	"net/url"
	"regexp"
	"strings"
	"unicode"

	"github.com/tidwall/gjson"
)

var videoMessageRedactions = []*regexp.Regexp{
	regexp.MustCompile(`(?i)(?:https?|wss?|ftp)://[^\s<>"'，。；！？、）]+`),
	regexp.MustCompile(`(?i)\b(?:[a-z0-9_-]+\.)+[a-z]{2,63}(?::[0-9]+)?(?:/[^\s<>"'，。；！？、）]*)?`),
	regexp.MustCompile(`\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?::[0-9]+)?`),
	regexp.MustCompile(`(?i)\b(?:bearer|basic)\s+[a-z0-9._~+/=-]+`),
	regexp.MustCompile(`(?i)\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|secret|authorization)\s*[=:]\s*(?:"[^"]*"|'[^']*'|[^\s,;，。；]+)`),
	regexp.MustCompile(`(?im)\b(?:set-cookie|cookie)\s*[:=][^\r\n]+`),
	regexp.MustCompile(`(?i)\bsk-[a-z0-9_-]+`),
	regexp.MustCompile(`(?i)data:[^\s<>"']+`),
}

// VideoPublicMessage is for the requesting user only, never server logs/storage.
// Read known human-readable fields, not arbitrary provider response objects.
func VideoPublicMessage(body []byte, privateValues ...string) string {
	if !gjson.ValidBytes(body) || !gjson.ParseBytes(body).IsObject() {
		return ""
	}
	messages := []string{}
	seen := map[string]bool{}
	var collect func(gjson.Result, int)
	collect = func(v gjson.Result, depth int) {
		if depth > 4 {
			return
		}
		if v.Type == gjson.String {
			message := strings.TrimSpace(v.String())
			if message != "" && !seen[message] {
				seen[message] = true
				messages = append(messages, message)
			}
		} else if v.IsArray() {
			v.ForEach(func(_, item gjson.Result) bool { collect(item, depth+1); return len(messages) < 100 })
		} else if v.IsObject() {
			for _, key := range []string{"error", "message", "msg", "detail", "last_error"} {
				collect(v.Get(key), depth+1)
			}
		}
	}
	collect(gjson.ParseBytes(body), 0)
	message := strings.Join(messages, "\n")
	// Redact whole addresses before exact secrets, so removing a secret cannot
	// turn a URL into an unrecognizable fragment containing another credential.
	for _, pattern := range videoMessageRedactions {
		message = pattern.ReplaceAllString(message, "[redacted]")
	}
	for _, value := range privateValues {
		if value == "" {
			continue
		}
		message = strings.ReplaceAll(message, value, "[redacted]")
		message = strings.ReplaceAll(message, url.QueryEscape(value), "[redacted]")
	}
	message = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) && r != '\n' && r != '\t' {
			return -1
		}
		return r
	}, message)
	runes := []rune(message)
	if len(runes) > 16384 {
		message = string(runes[:16384]) + "…"
	}
	return strings.TrimSpace(message)
}

// Keep Error generic in case a caller logs it; Message is already redacted.
type VideoUpstreamError struct{ Message string }

func (e *VideoUpstreamError) Error() string { return "video upstream request failed" }
