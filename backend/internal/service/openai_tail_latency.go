package service

import (
	"math"
	"sort"
	"sync"
	"time"
)

// The default in UseKeyModal gets stronger protection, not a different model or tier.
const quickStartModel = "gpt-6.1-sol"
const tailLifetime = 30 * time.Minute

type latencySample struct {
	at           int64
	first, total int
}

type latencyTails struct{ first95, first99, total95, total99 int }

type latencyWindow struct {
	model   string
	samples [100]latencySample
	next    int
	updated int64
	expires int64
	tails   latencyTails
}

type accountLatency struct {
	mu      sync.RWMutex
	windows [4]*latencyWindow // bounded even for arbitrary client model names
}

// Calculate nearest ranks on completion, never sort in the selection loop.
func (s *openAIAccountRuntimeStats) recordTail(id int64, model string, first, total int, now time.Time) {
	if id <= 0 || model == "" || len(model) > 256 || total <= 0 {
		return
	}
	a := &s.loadOrCreate(id).latency
	a.mu.Lock()
	defer a.mu.Unlock()
	slot := 0
	for i, w := range a.windows {
		if w == nil || w.model == model {
			slot = i
			break
		}
		if w.updated < a.windows[slot].updated {
			slot = i
		}
	}
	w := a.windows[slot]
	if w == nil || w.model != model {
		w = &latencyWindow{model: model}
		a.windows[slot] = w
	}
	w.updated = now.Unix()
	w.samples[w.next] = latencySample{w.updated, first, total}
	w.next = (w.next + 1) % len(w.samples)
	var ft, all [100]int
	n, m := 0, 0
	w.expires = now.Add(tailLifetime).Unix()
	for _, p := range w.samples {
		expiry := p.at + int64(tailLifetime/time.Second)
		if p.total <= 0 || expiry <= w.updated {
			continue
		}
		w.expires = min(w.expires, expiry)
		all[n] = p.total
		n++
		if p.first > 0 && p.first <= p.total {
			ft[m] = p.first
			m++
		}
	}
	w.tails.first95, w.tails.first99 = latencyRanks(ft[:m])
	w.tails.total95, w.tails.total99 = latencyRanks(all[:n])
}

func latencyRanks(values []int) (int, int) {
	n := len(values)
	if n < 20 {
		return 0, 0
	}
	sort.Ints(values)
	p95 := values[(95*n+99)/100-1]
	if n < 100 {
		return p95, 0
	}
	return p95, values[98]
}

func (s *openAIAccountRuntimeStats) tail(id int64, model string, now time.Time) latencyTails {
	v, ok := s.accounts.Load(id)
	if !ok {
		return latencyTails{}
	}
	a := &v.(*openAIAccountRuntimeStat).latency
	a.mu.RLock()
	defer a.mu.RUnlock()
	for _, w := range a.windows {
		if w != nil && w.model == model && now.Unix() < w.expires {
			return w.tails
		}
	}
	return latencyTails{}
}

// Only penalize a material gap to an observed peer. Do not infer slowness from
// a cold account or a single spike. Total latency gets less weight because it
// also depends on output length. Never drop an account from the fallback pool.
func (s *defaultOpenAIAccountScheduler) applyTailPenalty(req OpenAIAccountScheduleRequest, pool []openAIAccountCandidateScore, weight float64, now time.Time) bool {
	if s.stats == nil || weight <= 0 || len(pool) < 2 || req.RequestedModel == "" ||
		(req.Platform != "" && req.Platform != PlatformOpenAI) {
		return false
	}
	if req.StickyAccountID != 0 || req.StickyPreviousAccountID != 0 || req.GuardianParentAccountID != 0 ||
		req.DisableStickyEscape || req.PreserveStickyBinding || req.PreviousResponseID != "" {
		return false
	}
	best := func(a, b int) int {
		if a == 0 || b > 0 && b < a {
			return b
		}
		return a
	}
	var base latencyTails
	for i := range pool {
		c := &pool[i]
		if c.account.Platform != PlatformOpenAI {
			continue
		}
		model := ResolveOpenAIAccountUpstreamModelForRequest(c.account, req.RequestedModel, req.RequireCompact)
		t := s.stats.tail(c.account.ID, model, now)
		c.tail = t
		base.first95 = best(base.first95, t.first95)
		base.first99 = best(base.first99, t.first99)
		base.total95 = best(base.total95, t.total95)
		base.total99 = best(base.total99, t.total99)
	}
	gap := func(v, ref, margin int) float64 {
		if ref == 0 || v-ref <= margin {
			return 0
		}
		return clamp01(float64(v)/float64(ref) - 1.5)
	}
	capWeight := 0.25
	if req.RequestedModel == quickStartModel {
		capWeight = 0.5
	}
	changed := false
	for i := range pool {
		t := pool[i].tail
		first := math.Max(gap(t.first95, base.first95, 1000), gap(t.first99, base.first99, 1000))
		total := math.Max(gap(t.total95, base.total95, 5000), gap(t.total99, base.total99, 5000))
		if penalty := math.Min(weight, 2) * capWeight * math.Max(first, total/2); penalty > 0 {
			pool[i].score -= penalty
			changed = true
		}
	}
	return changed
}
