// Package signupguard evaluates new-account risk, never access to an existing account.
package signupguard

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/netip"
	"strings"
)

const Key = "registration_risk"
const Cookie = "sub2_signup"

type Rule struct {
	Enabled bool   `json:"enabled"`
	Minutes int    `json:"minutes"`
	Limit   int    `json:"limit"`
	Action  string `json:"action"`
}
type Policy struct {
	Enabled      bool   `json:"enabled"`
	Mode         string `json:"mode"`
	LoginCaptcha bool   `json:"login_captcha"`
	Captcha      string `json:"captcha"`
	IP           Rule   `json:"ip"`
	Browser      Rule   `json:"browser"`
	Device       Rule   `json:"device"`
	Pair         Rule   `json:"pair"`
	Networks     Rule   `json:"networks"`
	Burst        Rule   `json:"burst"`
	Missing      bool   `json:"missing"`
	Unusual      bool   `json:"unusual"`
	FastKey      bool   `json:"fast_key"`
	HoldMinutes  int    `json:"hold_minutes"`
}

func Default() Policy {
	return Policy{Enabled: true, Mode: "observe", LoginCaptcha: true, Captcha: "all", IP: Rule{true, 1440, 20, "verify"}, Browser: Rule{true, 1440, 3, "verify"}, Device: Rule{true, 1440, 5, "verify"}, Pair: Rule{true, 1440, 3, "verify"}, Networks: Rule{true, 60, 5, "verify"}, Burst: Rule{true, 1, 10, "verify"}, Missing: true, Unusual: true, FastKey: true, HoldMinutes: 60}
}
func Parse(raw string) Policy {
	p := Default()
	if raw != "" && (json.Unmarshal([]byte(raw), &p) != nil || !p.Valid()) {
		return Default()
	}
	return p
}
func (p Policy) Valid() bool {
	if (p.Mode != "observe" && p.Mode != "gentle" && p.Mode != "strict") || (p.Captcha != "off" && p.Captcha != "all" && p.Captcha != "smart") || p.HoldMinutes < 1 || p.HoldMinutes > 1440 {
		return false
	}
	for k, r := range p.Rules() {
		if r.Minutes < 1 || r.Minutes > 43200 || r.Limit < 1 || r.Limit > 10000 {
			return false
		}
		switch r.Action {
		case "record", "verify":
		case "deny":
			if k != "browser" && k != "pair" {
				return false
			}
		default:
			return false
		}
	}
	return true
}
func (p Policy) Rules() map[string]Rule {
	return map[string]Rule{"ip": p.IP, "browser": p.Browser, "device": p.Device, "pair": p.Pair, "networks": p.Networks, "burst": p.Burst}
}

type Counts struct {
	IP, Browser, Device, Pair, Networks, Burst               int
	Found, Unusual, AllowIP, AllowBrowser, AllowDevice, Held bool
}
type Decision struct {
	Action string
	Hits   []string
}

func (p Policy) Decide(c Counts) Decision {
	d := Decision{Action: "record"}
	if !p.Enabled {
		return d
	}
	hit := func(name string, r Rule, count int, skip bool) {
		if skip || !r.Enabled || count < r.Limit {
			return
		}
		d.Hits = append(d.Hits, name)
		if p.Mode == "observe" || r.Action == "record" || d.Action == "deny" {
			return
		}
		if p.Mode == "strict" && r.Action == "deny" {
			d.Action = "deny"
		} else if p.Captcha != "off" {
			d.Action = "verify"
		}
	}
	hit("ip", p.IP, c.IP, c.AllowIP)
	hit("browser", p.Browser, c.Browser, c.AllowBrowser)
	hit("pair", p.Pair, c.Pair, c.AllowBrowser || c.AllowIP)
	hit("device", p.Device, c.Device, c.AllowDevice)
	hit("networks", p.Networks, c.Networks, c.AllowDevice || c.AllowIP)
	hit("burst", p.Burst, c.Burst, c.AllowBrowser)
	if !c.Found && p.Missing {
		d.Hits = append(d.Hits, "missing")
	}
	if c.Unusual && p.Unusual {
		d.Hits = append(d.Hits, "unusual")
	}
	if c.Held && !c.AllowBrowser && p.Mode == "strict" {
		d.Action = "deny"
		d.Hits = append(d.Hits, "held")
	}
	return d
}
func Digest(v string) string {
	if v == "" {
		return ""
	}
	b := sha256.Sum256([]byte(v))
	return hex.EncodeToString(b[:])
}
func IsDigest(v string) bool {
	if len(v) != 64 {
		return false
	}
	_, err := hex.DecodeString(v)
	return err == nil
}
func IPHash(v string) string {
	a, e := netip.ParseAddr(v)
	if e != nil || a.Zone() != "" {
		return ""
	}
	return Digest(a.Unmap().String())
}

// An opaque, site-specific random browser ID. Never accept an arbitrary identifier supplied in a header.
func Browser(secret, raw string) (string, string) {
	if secret == "" {
		return "", ""
	}
	sign := func(v string) string {
		m := hmac.New(sha256.New, []byte(secret))
		m.Write([]byte(Cookie + ":" + v))
		return hex.EncodeToString(m.Sum(nil))
	}
	id, sig, ok := strings.Cut(raw, ".")
	if ok && IsDigest(id) && hmac.Equal([]byte(sig), []byte(sign(id))) {
		return Digest(id), ""
	}
	var buf [32]byte
	if _, e := rand.Read(buf[:]); e != nil {
		return "", ""
	}
	id = hex.EncodeToString(buf[:])
	return Digest(id), id + "." + sign(id)
}

type Session struct {
	IP, Browser, Device        string
	Unusual, Verified, Attempt bool
	Denied                     *Decision
	Policy                     Policy
	Store                      DB
}
type sessionKey struct{}

func With(ctx context.Context, s *Session) context.Context {
	return context.WithValue(ctx, sessionKey{}, s)
}
func From(ctx context.Context) *Session { s, _ := ctx.Value(sessionKey{}).(*Session); return s }
func (s *Session) Locks() []string {
	var keys []string
	if s == nil || !s.Policy.Enabled {
		return nil
	}
	for _, v := range []string{s.IP, s.Browser, s.Device} {
		if v != "" {
			keys = append(keys, "signup:"+v)
		}
	}
	return keys
}

func Settings(raw string) *Policy { p := Parse(raw); return &p }
