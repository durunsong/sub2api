//go:build e2e

package integration

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// The server and database must be disposable, loopback-only instances. The test never
// calls the gateway with the synthetic credentials or attempts any external requests.
func TestUpstreamManagement(t *testing.T) {
	if os.Getenv("UPSTREAM_E2E_ISOLATED") != "1" {
		t.Skip("requires disposable loopback Go/Postgres setup; see verification.md")
	}
	endpoint, e := url.Parse(os.Getenv("UPSTREAM_E2E_URL"))
	require.NoError(t, e)
	require.Equal(t, "http", endpoint.Scheme)
	require.Equal(t, "127.0.0.1", endpoint.Hostname())
	require.Empty(t, endpoint.Path)
	require.NotEmpty(t, endpoint.Port())
	dsn, e := url.Parse(os.Getenv("UPSTREAM_E2E_DSN"))
	require.NoError(t, e)
	require.Equal(t, "postgres", dsn.Scheme)
	require.Equal(t, "127.0.0.1", dsn.Hostname())
	require.Equal(t, "/upstream_test", dsn.Path)
	require.NotEmpty(t, dsn.Port())
	require.Equal(t, "disable", dsn.Query().Get("sslmode"))
	db, e := sql.Open("postgres", dsn.String())
	require.NoError(t, e)
	defer db.Close()
	ctx := context.Background()
	require.NoError(t, db.PingContext(ctx))
	// The disposable app ships with Model Plaza disabled by default.
	_, e = db.ExecContext(ctx, `INSERT INTO settings(key,value) VALUES('model_plaza_enabled','true') ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`)
	require.NoError(t, e)
	client := &http.Client{Timeout: 12 * time.Second, Transport: &http.Transport{}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	type obj = map[string]any
	request := func(auth, objHeader, method, path string, payload any) (int, json.RawMessage, error) {
		body, e := json.Marshal(payload)
		if e != nil {
			return 0, nil, e
		}
		r, e := http.NewRequest(method, endpoint.String()+"/api/v1"+path, bytes.NewReader(body))
		if e != nil {
			return 0, nil, e
		}
		r.Header.Set("Content-Type", "application/json")
		if auth != "" {
			r.Header.Set(objHeader, auth)
		}
		resp, e := client.Do(r)
		if e != nil {
			return 0, nil, e
		}
		defer resp.Body.Close()
		var raw struct {
			Data json.RawMessage `json:"data"`
		}
		e = json.NewDecoder(resp.Body).Decode(&raw)
		return resp.StatusCode, raw.Data, e
	}
	call := func(auth, header, method, path string, payload any, want int) json.RawMessage {
		t.Helper()
		code, raw, e := request(auth, header, method, path, payload)
		require.NoError(t, e, method+" "+path)
		require.Equal(t, want, code, method+" "+path)
		return raw
	}
	login := func(email string) string {
		t.Helper()
		var session struct {
			Access string `json:"access_token"`
		}
		raw := call("", "", http.MethodPost, "/auth/login", obj{"email": email, "password": os.Getenv("UPSTREAM_E2E_PASSWORD")}, 200)
		require.NoError(t, json.Unmarshal(raw, &session))
		require.NotEmpty(t, session.Access)
		return "Bearer " + session.Access
	}
	admin := login("upstream@example.test")
	user := login("regular@example.test")
	api := func(method, path string, input any, want int) json.RawMessage {
		return call(admin, "Authorization", method, path, input, want)
	}
	api("POST", "/admin/compliance/accept", obj{"language": "zh", "phrase": service.AdminComplianceAckPhraseZH}, 200)
	base := "/admin/upstreams"
	for _, path := range []string{"", "/account-options", "/usage", "/usage/details?parent=1"} {
		call("", "", "GET", base+path, nil, 401)
		call(user, "Authorization", "GET", base+path, nil, 403)
	}
	call(user, "Authorization", "POST", base, obj{}, 403)
	var scoped struct {
		Key string `json:"key"`
	}
	tag := "e2e-" + uuid.NewString()[:8]
	require.NoError(t, json.Unmarshal(api("POST", "/admin/settings/admin-api-keys", obj{"name": tag, "enabled": true, "policy": obj{"global_permissions": []string{"users.read"}}}, 200), &scoped))
	require.NotEmpty(t, scoped.Key)
	for _, path := range []string{"", "/account-options", "/usage", "/usage/details?parent=1"} {
		call(scoped.Key, "x-api-key", "GET", base+path, nil, 403)
	}
	for _, path := range []string{"", "/purchase-preview"} {
		call(scoped.Key, "x-api-key", "POST", base+path, obj{}, 403)
	}
	var userID, keyID int64
	require.NoError(t, db.QueryRowContext(ctx, `SELECT id FROM users WHERE email='regular@example.test'`).Scan(&userID))
	require.NoError(t, db.QueryRowContext(ctx, `INSERT INTO api_keys(user_id,key,name,status) VALUES($1,$2,$2,'inactive') RETURNING id`, userID, tag).Scan(&keyID))
	ids := []int64{}
	for i := 1; i <= 7; i++ {
		var result struct {
			ID int64 `json:"id"`
		}
		platform := "openai"
		if i == 6 {
			platform = "kiro"
		}
		name := fmt.Sprintf("%s-YF-%02d", tag, i)
		if i == 4 {
			name = tag + "-YF-01"
		}
		cred := obj{"api_key": "synthetic-never-send"}
		typ := "apikey"
		if platform == "kiro" {
			typ = "oauth"
			cred = obj{"access_token": "synthetic-never-send"}
		}
		require.NoError(t, json.Unmarshal(api("POST", "/admin/accounts", obj{"name": name, "platform": platform, "type": typ, "credentials": cred, "upstream_billing_probe_enabled": false}, 200), &result))
		require.Positive(t, result.ID)
		ids = append(ids, result.ID)
	}
	create := func(name string, ids []int64) int64 {
		var s struct {
			ID int64 `json:"id"`
		}
		require.NoError(t, json.Unmarshal(api("POST", base, obj{"name": tag + name, "account_ids": ids}, 200), &s))
		return s.ID
	}
	supplier := create("-云帆聚合", ids[:3])
	id := strconv.FormatInt(supplier, 10)
	decode := func(raw []byte, out any) { t.Helper(); require.NoError(t, json.Unmarshal(raw, out)) }
	var read struct {
		Accounts []service.SupplierAccount `json:"accounts"`
		Version  int64                     `json:"version"`
	}
	decode(api("GET", base+"/"+id, nil, 200), &read)
	require.Len(t, read.Accounts, 3)
	create("-control", ids[3:4])
	costID := strconv.FormatInt(create("-cost", ids[5:6]), 10)
	results := make(chan int, 2)
	for _, name := range []string{"-race-a", "-race-b"} {
		go func() {
			code, _, e := request(admin, "Authorization", "POST", base, obj{"name": tag + name, "account_ids": ids[6:]})
			if e != nil {
				code = 0
			}
			results <- code
		}()
	}
	require.ElementsMatch(t, []int{200, 409}, []int{<-results, <-results})
	var report struct {
		Start, End time.Time
		Total      struct {
			Tokens, Requests int64
			Cost             json.RawMessage
		}
		Rows []service.UpstreamRow
	}
	load := func(id, extra string) {
		t.Helper()
		decode(api("GET", base+"/usage?supplier_id="+id+extra, nil, 200), &report)
	}
	load(id, "")
	require.Zero(t, report.Total.Tokens)
	store := repository.NewUsageLogRepository(nil, db)
	add := func(aid int64, model string, n int, when time.Time, credits *float64) {
		t.Helper()
		var billed int
		log := service.UsageLog{UserID: userID, APIKeyID: keyID, AccountID: aid, RequestID: uuid.NewString(), RequestedModel: "alias", UpstreamModel: &model, Model: "response", InputTokens: n, CreatedAt: when, KiroCredits: credits}
		if n > 1000 {
			log.InputTokens -= 100
			log.CacheReadTokens = 50
			log.CacheCreationTokens = 30
			log.CacheCreation5mTokens = 30
			log.OutputTokens = 20
		}
		ok, e := store.Create(ctx, &log)
		require.NoError(t, e)
		require.True(t, ok)
		require.NoError(t, db.QueryRowContext(ctx, `SELECT input_tokens+output_tokens+cache_read_tokens+cache_creation_tokens FROM usage_logs WHERE request_id=$1`, log.RequestID).Scan(&billed))
		require.Equal(t, n, billed)
	}
	models := []string{"gpt-5.4", "gpt-5-mini", "claude-sonnet-4.6", "claude-opus-4.6", "gemini-3-pro"}
	matrix := [][]int{{96, 48, 40, 12, 22}, {56, 26, 50, 10, 30}, {16, 28, 24, 2, 22}}
	for i, row := range matrix {
		for j, n := range row {
			add(ids[i], models[j], n*1000000, report.Start.AddDate(0, 0, i), nil)
		}
	}
	add(ids[0], models[0], 5, report.End, nil)
	add(ids[3], models[2], 8, report.Start, nil)
	add(ids[4], models[2], 9, report.Start, nil)
	// The contested supplier also carries an isolated, multipage model result.
	for i := 1; i <= 27; i++ {
		add(ids[6], fmt.Sprintf("pager-model-%02d", i), i, report.Start, nil)
	}
	points := 2697.0
	add(ids[5], "claude-sonnet-4.6", 222, report.Start, &points)
	load(id, "")
	require.EqualValues(t, 482000000, report.Total.Tokens)
	require.EqualValues(t, 15, report.Total.Requests)
	var timed struct{ Trend []struct{ Requests int64 } }
	decode(api("GET", base+"/usage?supplier_id="+id, nil, 200), &timed)
	var sumRequests int64
	for _, bucket := range timed.Trend {
		sumRequests += bucket.Requests
	}
	require.EqualValues(t, 15, sumRequests)
	load(id, "&vendor=Anthropic")
	require.EqualValues(t, 138000000, report.Total.Tokens)
	load(id, "&vendor=Anthropic&q=sonnet&group_by=model")
	require.EqualValues(t, 114000000, report.Total.Tokens)
	var details service.UpstreamDetails
	decode(api("GET", base+"/usage/details?supplier_id="+id+"&parent="+id, nil, 200), &details)
	require.Len(t, details.Rows, 15)
	require.EqualValues(t, 482000000, details.Total.Tokens)
	for _, cell := range details.Rows {
		for i, row := range matrix {
			if cell.AccountID == ids[i] {
				for j, n := range row {
					if cell.Model == models[j] {
						require.EqualValues(t, n*1000000, cell.Tokens)
					}
				}
			}
		}
	}
	decode(api("GET", base+"/usage/details?supplier_id="+id+"&group_by=model&parent=claude-sonnet-4.6", nil, 200), &details)
	require.Len(t, details.Rows, 3)
	require.EqualValues(t, 114000000, details.Total.Tokens)
	for i, n := range []int64{40, 50, 24} {
		require.EqualValues(t, n*1000000, details.Rows[i].Tokens)
	}
	for _, x := range []struct {
		q string
		n int64
	}{{"&vendor=Anthropic", 52000000}, {"", 218000000}} {
		load(id, "&q="+tag+"-YF-01"+x.q)
		require.Equal(t, x.n, report.Total.Tokens)
	}
	history := func() string {
		var value string
		require.NoError(t, db.QueryRowContext(ctx, `SELECT json_build_array(balance,(SELECT count(*) FROM usage_logs WHERE api_key_id=$2),(SELECT sum(input_tokens) FROM usage_logs WHERE api_key_id=$2),(SELECT sum(actual_cost) FROM usage_logs WHERE api_key_id=$2),(SELECT count(*) FROM user_subscriptions WHERE user_id=$1))::text FROM users WHERE id=$1`, userID, keyID).Scan(&value))
		return value
	}
	before := history()
	write := func(version int, price, points, unit any, want int) {
		api("PUT", base+"/"+costID, obj{"name": tag + "-cost", "version": version, "account_ids": ids[5:6], "purchase": obj{"paid": price, "points": points, "unit": unit}}, want)
	}
	write(1, "2900", "5000", service.PurchaseUnitKiroCredits, 200)
	load(costID, "")
	require.Contains(t, string(report.Total.Cost), `"amount":"1564.26"`)
	preview := api("POST", base+"/purchase-preview", obj{"supplier_id": mustUpstreamID(t, costID), "account_ids": ids[5:6], "days": 30, "purchase": obj{"paid": "2500", "points": "5000", "unit": service.PurchaseUnitKiroCredits}}, 200)
	require.Contains(t, string(preview), `"unit_price":"0.5000"`)
	require.Contains(t, string(preview), `"amount":"1348.50"`)
	for _, price := range []string{"-1", "0.001"} {
		write(2, price, "5000", service.PurchaseUnitKiroCredits, 400)
	}
	write(2, "2500", "0", service.PurchaseUnitKiroCredits, 400)
	write(2, "2500", nil, nil, 400)
	write(1, "2500", "5000", service.PurchaseUnitKiroCredits, 409)
	load(costID, "")
	require.Contains(t, string(report.Total.Cost), `"amount":"1564.26"`)
	write(2, "2500", "5000", service.PurchaseUnitKiroCredits, 200)
	load(costID, "")
	require.Contains(t, string(report.Total.Cost), `"amount":"1348.50"`)
	for _, query := range []string{"&group_by=account", "&group_by=model&vendor=Anthropic", ""} {
		snapshot := api("GET", base+"/usage?supplier_id="+costID+query, nil, 200)
		var costs struct {
			Trend, Vendors, Rows []struct{ Cost struct{ Amount *string } }
		}
		decode(snapshot, &costs)
		for _, category := range []int{0, 1, 2} {
			rows := [][]struct{ Cost struct{ Amount *string } }{costs.Trend, costs.Vendors, costs.Rows}[category]
			var count int
			for _, row := range rows {
				if row.Cost.Amount != nil {
					require.Equal(t, "1348.50", *row.Cost.Amount)
					count++
				}
			}
			require.Equal(t, 1, count)
		}
	}
	rawCost := api("GET", base+"/usage/details?supplier_id="+costID+"&parent="+costID, nil, 200)
	require.Contains(t, string(rawCost), `"amount":"1348.50"`)
	write(3, nil, nil, nil, 200)
	load(costID, "")
	require.Contains(t, string(report.Total.Cost), `"amount":null`)
	write(4, "0", "5000", service.PurchaseUnitKiroCredits, 200)
	load(costID, "")
	require.Contains(t, string(report.Total.Cost), `"amount":"0.00"`)
	write(5, "2500", "5000", nil, 200)
	load(costID, "")
	require.Contains(t, string(report.Total.Cost), `"missing_credits":1`)
	require.Equal(t, before, history())
	for _, path := range []string{"/usage", "/model-plaza"} {
		raw := call(user, "Authorization", "GET", path, nil, 200)
		require.False(t, strings.Contains(string(raw), "purchase_paid_cny") || strings.Contains(string(raw), "missing_credits"))
	}
	api("GET", "/admin/accounts", nil, 200)
	api("GET", "/admin/usage", nil, 200)
	api("GET", "/admin/dashboard/stats", nil, 200)
	t.Logf("browser fixture prefix: %s", tag)
	t.Log("real admin auth, conflict, 482M matrix, 138M/114M, 40/50/24, 52/218, scoped/regular isolation, RMB repricing and unchanged usage/balance verified")
}
func mustUpstreamID(t *testing.T, value string) int64 {
	t.Helper()
	id, e := strconv.ParseInt(value, 10, 64)
	require.NoError(t, e)
	return id
}
