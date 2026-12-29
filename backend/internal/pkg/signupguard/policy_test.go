package signupguard

import "testing"

func TestSignupDecisions(t *testing.T) {
	p := Default()
	if !p.LoginCaptcha || p.Captcha != "all" || p.Mode != "observe" {
		t.Fatal(p)
	}
	p.Captcha = "smart"
	c := Counts{Browser: 4, IP: 40, Device: 9, Pair: 6, Networks: 6, Found: true}
	if d := p.Decide(c); d.Action != "record" || len(d.Hits) == 0 {
		t.Fatal(d)
	}
	p.Mode = "gentle"
	if d := p.Decide(c); d.Action != "verify" {
		t.Fatal(d)
	}
	p.Mode = "strict"
	p.Browser.Action = "deny"
	if d := p.Decide(c); d.Action != "deny" {
		t.Fatal(d)
	}
	c.Browser = 0
	c.Pair = 0
	c.AllowBrowser = true
	if d := p.Decide(c); d.Action != "verify" {
		t.Fatal(d)
	}
	c = Counts{}
	if d := p.Decide(c); d.Action != "record" {
		t.Fatal(d)
	}
	p.Device.Action = "deny"
	if p.Valid() {
		t.Fatal("weak device signal must not deny")
	}
}

func TestBrowserCookieIntegrity(t *testing.T) {
	id, cookie := Browser("test", " ")
	same, reissue := Browser("test", cookie)
	if same != id || reissue != "" || !IsDigest(id) {
		t.Fatal("browser continuity")
	}
	if changed, _ := Browser("test", cookie+"x"); changed == id {
		t.Fatal("accepted modified cookie")
	}
	if other, _ := Browser("other", cookie); other == id {
		t.Fatal("accepted foreign cookie")
	}
	if IPHash("::ffff:192.0.2.1") != IPHash("192.0.2.1") {
		t.Fatal("address canonicalization")
	}
}
