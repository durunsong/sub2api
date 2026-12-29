package signupguard

import (
	"context"
	"errors"
	"strings"
	"time"
)

type EventRow struct {
	ID       int64     `json:"id"`
	At       time.Time `json:"at"`
	Account  string    `json:"account"`
	IP       string    `json:"ip"`
	Browser  string    `json:"browser"`
	Device   string    `json:"device"`
	Outcome  string    `json:"outcome"`
	Hits     string    `json:"hits"`
	Accounts int       `json:"accounts"`
	Networks int       `json:"networks"`
}
type Exception struct {
	Kind   string     `json:"kind"`
	Digest string     `json:"digest"`
	Note   string     `json:"note"`
	Until  *time.Time `json:"until"`
}

func Exceptions(ctx context.Context, db DB) ([]Exception, error) {
	rows, e := db.QueryContext(ctx, `SELECT kind,digest,note,until_at FROM signup_overrides WHERE until_at IS NULL OR until_at>now() ORDER BY kind,until_at,digest`)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	items := []Exception{}
	for rows.Next() {
		var v Exception
		if err := rows.Scan(&v.Kind, &v.Digest, &v.Note, &v.Until); err != nil {
			return nil, err
		}
		items = append(items, v)
	}
	return items, rows.Err()
}
func SetException(ctx context.Context, db DB, v Exception, remove bool) error {
	switch v.Kind {
	case "ip":
		if !IsDigest(v.Digest) {
			v.Digest = IPHash(strings.TrimSpace(v.Digest))
		}
	case "device", "browser", "hold":
	case "pair":
		if !remove {
			return errors.New("invalid kind")
		}
	default:
		return errors.New("invalid kind")
	}
	if !IsDigest(v.Digest) || len(v.Note) > 400 {
		return errors.New("invalid exception")
	}
	v.Digest = strings.ToLower(v.Digest)
	if remove {
		_, e := db.ExecContext(ctx, `DELETE FROM signup_overrides WHERE kind=$1 AND digest=$2`, v.Kind, v.Digest)
		return e
	}
	if (v.Until != nil && !v.Until.After(time.Now())) || (v.Kind == "hold" && (v.Until == nil || v.Until.After(time.Now().Add(24*time.Hour)))) {
		return errors.New("invalid expiry")
	}
	_, err := db.ExecContext(ctx, `INSERT INTO signup_overrides(kind,digest,note,until_at) VALUES($1,$2,$3,$4) ON CONFLICT(kind,digest) DO UPDATE SET note=excluded.note,automatic=FALSE,until_at=excluded.until_at`, v.Kind, v.Digest, strings.TrimSpace(v.Note), v.Until)
	return err
}
func Events(ctx context.Context, db DB, tab, filter string, page int, fastKey bool) ([]EventRow, error) {
	// Derive the post-registration signal on admin reads only. No key material or key-path hook.
	query := `WITH entries AS (
 SELECT e.*,coalesce(u.email,'') AS account,concat_ws(',',nullif(e.hits,''),CASE WHEN $1 AND EXISTS(SELECT 1 FROM api_keys k WHERE k.user_id=e.user_id AND k.created_at BETWEEN e.at AND e.at+interval '5 minutes') THEN 'fast_key' END) AS reasons
 FROM signup_events e LEFT JOIN users u ON u.id=e.user_id AND u.deleted_at IS NULL
 WHERE at>now()-interval '30 days' AND outcome<>'attempt'
 AND ($2='' OR e.ip=$2 OR e.browser=$2 OR e.device=$2 OR lower(u.email)=lower($2))) `
	switch tab {
	case "devices":
		query += `SELECT max(id),max(at),'','',browser,'','','',count(DISTINCT user_id),count(DISTINCT nullif(ip,'')) FROM entries WHERE browser<>'' GROUP BY browser ORDER BY max(id) DESC`
	case "registrations", "risks":
		query += `SELECT id,at,account,ip,browser,device,outcome,reasons,0,0 FROM entries WHERE `
		if tab == "risks" {
			query += `reasons<>''`
		} else {
			query += `user_id IS NOT NULL`
		}
		query += ` ORDER BY id DESC`
	default:
		return nil, errors.New("invalid view")
	}
	rows, err := db.QueryContext(ctx, query+` LIMIT 26 OFFSET $3`, fastKey, filter, (page-1)*25)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []EventRow{}
	for rows.Next() {
		var r EventRow
		if err = rows.Scan(&r.ID, &r.At, &r.Account, &r.IP, &r.Browser, &r.Device, &r.Outcome, &r.Hits, &r.Accounts, &r.Networks); err != nil {
			return nil, err
		}
		items = append(items, r)
	}
	return items, rows.Err()
}
