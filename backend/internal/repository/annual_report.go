package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

const annualFrom = `GREATEST($2::timestamptz,(SELECT expired_before FROM usage_group_rollup_state WHERE id=1))`
const annualFilter = `user_id=$1 AND created_at >= ` + annualFrom + ` AND created_at < $3 AND request_type <> $4`

func (r *usageLogRepository) AnnualState(ctx context.Context, id int64, w service.AnnualWindow) (service.AnnualState, error) {
	var s service.AnnualState
	err := scanSingleRow(ctx, r.sql, `
  SELECT u.created_at, a.user_id IS NOT NULL,
         COALESCE(a.snapshot->>'preview' = 'true', false), a.shown_at IS NOT NULL,
         a.viewed_at IS NOT NULL, COALESCE(a.remind_later, false),
         CASE WHEN a.user_id IS NOT NULL THEN true
              ELSE EXISTS(SELECT 1 FROM usage_logs WHERE `+annualFilter+`) END
  FROM users u
  LEFT JOIN user_annual_reports a ON a.user_id=u.id AND a.report_year=$5
  WHERE u.id=$1`,
		[]any{id, w.Start, w.End, service.RequestTypeCyberBlocked, service.AnnualReportYear}, &s.Registered, &s.Saved, &s.SavedPreview, &s.Shown, &s.Viewed, &s.Later, &s.Available)
	return s, err
}

func (r *usageLogRepository) AnnualRows(ctx context.Context, id int64, w service.AnnualWindow) ([]service.AnnualRow, time.Time, error) {
	model := resolveModelDimensionExpression(usagestats.ModelSourceRequested)
	rows, err := r.sql.QueryContext(ctx, `
  SELECT to_char(created_at AT TIME ZONE $5,'YYYY-MM-DD'), `+model+`,
         COUNT(*), SUM(input_tokens), SUM(output_tokens),
         SUM(cache_read_tokens), SUM(cache_creation_tokens), `+annualFrom+`
  FROM usage_logs WHERE `+annualFilter+`
  GROUP BY 1,2 ORDER BY 1`, id, w.Start, w.End, service.RequestTypeCyberBlocked, w.Start.Location().String())
	if err != nil {
		return nil, time.Time{}, err
	}
	defer rows.Close()
	var data []service.AnnualRow
	var from time.Time
	for rows.Next() {
		var row service.AnnualRow
		if err := rows.Scan(&row.Day, &row.Model, &row.Requests, &row.Input, &row.Output, &row.Read, &row.Write, &from); err != nil {
			return nil, time.Time{}, err
		}
		data = append(data, row)
	}
	return data, from.In(w.Start.Location()), rows.Err()
}

// Only advance a preview. A late request must never overwrite a newer preview or a final report.
func (r *usageLogRepository) SaveAnnual(ctx context.Context, id int64, action string, report *service.AnnualReport) (*service.AnnualReport, error) {
	args := []any{id, service.AnnualReportYear}
	if report != nil {
		raw, err := json.Marshal(report)
		if err != nil {
			return nil, err
		}
		_, err = r.sql.ExecContext(ctx, `
  INSERT INTO user_annual_reports AS a (user_id,report_year,snapshot) VALUES($1,$2,$3::jsonb)
  ON CONFLICT (user_id,report_year) DO UPDATE SET snapshot=EXCLUDED.snapshot
  WHERE a.snapshot->>'preview' = 'true'
    AND (EXCLUDED.snapshot->>'preview' = 'false'
         OR (EXCLUDED.snapshot->>'until')::timestamptz > (a.snapshot->>'until')::timestamptz)`,
			id, service.AnnualReportYear, string(raw))
		if err != nil {
			return nil, err
		}
	}
	query := `UPDATE user_annual_reports
  SET viewed_at=COALESCE(viewed_at, now()), remind_later=false
  WHERE user_id=$1 AND report_year=$2 RETURNING snapshot`
	if action == "claim" {
		query = `UPDATE user_annual_reports SET shown_at=now()
   WHERE user_id=$1 AND report_year=$2 AND shown_at IS NULL AND viewed_at IS NULL
   RETURNING snapshot`
	}
	var raw []byte
	err := scanSingleRow(ctx, r.sql, query, args, &raw)
	if action == "claim" && errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var saved service.AnnualReport
	if err = json.Unmarshal(raw, &saved); err != nil {
		return nil, err
	}
	return &saved, nil
}

func (r *usageLogRepository) RemindAnnual(ctx context.Context, id int64, later bool) error {
	_, err := r.sql.ExecContext(ctx, `UPDATE user_annual_reports SET remind_later=$3 WHERE user_id=$1 AND report_year=$2 AND shown_at IS NOT NULL AND viewed_at IS NULL`, id, service.AnnualReportYear, later)
	return err
}
