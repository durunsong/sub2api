package signupguard

import (
	"context"
	"database/sql"
	"strings"
	"time"
)

// DB is implemented both by the outer repository and the transaction-bound ent client.
type DB interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}
type Provider interface{ SignupDB() DB }

func Database(repo any) DB {
	if p, ok := repo.(Provider); ok {
		return p.SignupDB()
	}
	return nil
}
func one(ctx context.Context, db DB, q string, args []any, dest ...any) error {
	rows, err := db.QueryContext(ctx, q, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	if !rows.Next() {
		if rows.Err() != nil {
			return rows.Err()
		}
		return sql.ErrNoRows
	}
	return rows.Scan(dest...)
}
func (s *Session) Evaluate(ctx context.Context, db DB) (Decision, error) {
	p := s.Policy
	c := Counts{Found: s.Device != "", Unusual: s.Unusual}
	if !p.Enabled || db == nil {
		return Decision{Action: "record"}, nil
	}
	// Counts include only commits whose account is still active. Never group unknown browsers/devices.
	err := one(ctx, db, `WITH recent AS (
 SELECT e.*, extract(epoch FROM statement_timestamp()-e.at)/60 AS age FROM signup_events e
 LEFT JOIN users u ON e.user_id=u.id WHERE e.at>statement_timestamp()-interval '30 days'
 AND ((e.ip=$1 AND $1<>'') OR (e.browser=$2 AND $2<>'') OR (e.device=$3 AND $3<>''))
 AND ((e.user_id IS NOT NULL AND u.id IS NOT NULL AND u.deleted_at IS NULL) OR e.outcome='attempt')
 ), exceptions AS (SELECT * FROM signup_overrides WHERE until_at IS NULL OR until_at>statement_timestamp())
 SELECT count(*) FILTER(WHERE ip=$1 AND $1<>'' AND age<$4 AND user_id IS NOT NULL),
 count(*) FILTER(WHERE browser=$2 AND $2<>'' AND age<$5 AND user_id IS NOT NULL),
 count(*) FILTER(WHERE device=$3 AND $3<>'' AND age<$6 AND user_id IS NOT NULL),
 count(*) FILTER(WHERE ip=$1 AND browser=$2 AND $2<>'' AND $1<>'' AND age<$7 AND user_id IS NOT NULL),
 count(DISTINCT ip) FILTER(WHERE device=$3 AND $3<>'' AND ip<>'' AND ip<>$1 AND age<$8 AND user_id IS NOT NULL),
 count(*) FILTER(WHERE browser=$2 AND $2<>'' AND age<$9 AND outcome='attempt'),
 EXISTS(SELECT 1 FROM exceptions WHERE kind='ip' AND digest=$1),
 EXISTS(SELECT 1 FROM exceptions WHERE kind='browser' AND digest=$2),
 EXISTS(SELECT 1 FROM exceptions WHERE kind='device' AND digest=$3),
 EXISTS(SELECT 1 FROM exceptions WHERE (kind='hold' AND digest=$2 AND (NOT automatic OR $11)) OR (kind='pair' AND digest=$10 AND $12 AND NOT EXISTS(SELECT 1 FROM exceptions WHERE kind='ip' AND digest=$1))) FROM recent`,
		[]any{s.IP, s.Browser, s.Device, p.IP.Minutes, p.Browser.Minutes, p.Device.Minutes, p.Pair.Minutes, p.Networks.Minutes, p.Burst.Minutes, Digest(s.IP + ":" + s.Browser), p.Browser.Enabled && p.Browser.Action == "deny", p.Pair.Enabled && p.Pair.Action == "deny"}, &c.IP, &c.Browser, &c.Device, &c.Pair, &c.Networks, &c.Burst, &c.AllowIP, &c.AllowBrowser, &c.AllowDevice, &c.Held)
	if err != nil {
		return Decision{}, err
	}
	if s.Attempt && c.Burst > 0 {
		c.Burst--
	}
	return p.Decide(c), nil
}
func (s *Session) Event(ctx context.Context, db DB, user any, outcome string, d Decision) error {
	_, err := db.ExecContext(ctx, `INSERT INTO signup_events(user_id,ip,browser,device,outcome,hits) VALUES($1,$2,$3,$4,$5,$6)`, user, s.IP, s.Browser, s.Device, outcome, strings.Join(d.Hits, ","))
	return err
}

// A provider proof verified at code issuance covers one new account. Consumption rolls back with creation.
func (s *Session) Approve(ctx context.Context) error {
	s.Verified = true
	if s.Store == nil || s.Browser == "" || s.IP == "" {
		return nil
	}
	_, err := s.Store.ExecContext(ctx, `INSERT INTO signup_proofs(browser,ip,until_at) VALUES($1,$2,now()+interval '10 minutes') ON CONFLICT(browser) DO UPDATE SET ip=excluded.ip,until_at=excluded.until_at`, s.Browser, s.IP)
	return err
}
func (s *Session) Approved(ctx context.Context) bool {
	if s.Store == nil || s.Browser == "" || s.IP == "" {
		return false
	}
	var found bool
	return one(ctx, s.Store, `SELECT EXISTS(SELECT 1 FROM signup_proofs WHERE browser=$1 AND ip=$2 AND until_at>now())`, []any{s.Browser, s.IP}, &found) == nil && found
}
func (s *Session) Consume(ctx context.Context, db DB) (bool, error) {
	if s.Browser == "" || s.IP == "" {
		return s.Verified, nil
	}
	res, err := db.ExecContext(ctx, `DELETE FROM signup_proofs WHERE browser=$1 AND ip=$2 AND until_at>statement_timestamp()`, s.Browser, s.IP)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return s.Verified || n > 0, err
}
func (s *Session) Finish(ctx context.Context) {
	if s == nil || s.Store == nil || !s.Policy.Enabled {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
	defer cancel()
	if d := s.Denied; d != nil {
		_ = s.Event(ctx, s.Store, nil, "denied", *d)
		if d.Action == "deny" && s.Browser != "" && !strings.Contains(strings.Join(d.Hits, ","), "held") {
			kind, key := "hold", s.Browser
			if s.Policy.Browser.Action != "deny" || !strings.Contains(strings.Join(d.Hits, ","), "browser") {
				kind = "pair"
				key = Digest(s.IP + ":" + s.Browser)
			}
			_, _ = s.Store.ExecContext(ctx, `INSERT INTO signup_overrides(kind,digest,note,automatic,until_at) VALUES($1,$2,'auto',TRUE,now()+$3*interval '1 minute') ON CONFLICT(kind,digest) DO UPDATE SET until_at=excluded.until_at,automatic=TRUE,note=excluded.note WHERE signup_overrides.until_at<=now()`, kind, key, s.Policy.HoldMinutes)
		}
	}
}

// Runs with the scheduled retention worker, even when registration is disabled.
func Cleanup(ctx context.Context, db DB) {
	for _, q := range []string{`DELETE FROM signup_events WHERE at<now()-interval '30 days'`, `DELETE FROM signup_proofs WHERE until_at<=now()`, `DELETE FROM signup_overrides WHERE until_at<=now()`, `DELETE FROM login_failure_windows WHERE until_at<=now()`} {
		_, _ = db.ExecContext(ctx, q)
	}
}

func LoginHeld(ctx context.Context, db DB, subject string) bool {
	if db == nil || subject == "" {
		return false
	}
	var held bool
	return one(ctx, db, `SELECT EXISTS(SELECT 1 FROM login_failure_windows WHERE subject=$1 AND failures>=5 AND until_at>now())`, []any{subject}, &held) == nil && held
}
func FailLogin(ctx context.Context, db DB, subject string) error {
	if db == nil || subject == "" {
		return nil
	}
	_, err := db.ExecContext(ctx, `INSERT INTO login_failure_windows AS w(subject,failures,until_at) VALUES($1,1,now()+interval '15 minutes')
 ON CONFLICT(subject) DO UPDATE SET failures=CASE WHEN w.until_at<=now() THEN 1 ELSE w.failures+1 END,
 until_at=CASE WHEN w.until_at<=now() OR w.failures=4 THEN excluded.until_at ELSE w.until_at END`, subject)
	return err
}
