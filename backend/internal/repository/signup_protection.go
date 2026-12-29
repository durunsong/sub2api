package repository

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/pkg/signupguard"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// Do not poison the caller's transaction if an optional observation query fails.
func signupStep(ctx context.Context, db signupguard.DB, optional bool, fn func() error) error {
	if !optional {
		return fn()
	}
	if _, err := db.ExecContext(ctx, "SAVEPOINT signup_observation"); err != nil {
		return err
	}
	if err := fn(); err != nil {
		if _, rollbackErr := db.ExecContext(ctx, "ROLLBACK TO SAVEPOINT signup_observation"); rollbackErr != nil {
			return rollbackErr
		}
	}
	_, err := db.ExecContext(ctx, "RELEASE SAVEPOINT signup_observation")
	return err
}
func checkSignup(ctx context.Context, db signupguard.DB, s *signupguard.Session) (signupguard.Decision, error) {
	var d signupguard.Decision
	if s == nil || !s.Policy.Enabled {
		return d, nil
	}
	err := signupStep(ctx, db, s.Policy.Mode == "observe", func() error {
		var err error
		d, err = s.Evaluate(ctx, db)
		if err != nil {
			return err
		}
		if s.Policy.Captcha == "smart" && s.Policy.Mode != "observe" {
			s.Verified, err = s.Consume(ctx, db)
			if err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return d, service.ErrRegistrationUnavailable
	}
	if d.Action == "deny" || (d.Action == "verify" && s.Policy.Captcha == "smart" && !s.Verified) {
		s.Denied = &d
		return d, service.ErrRegistrationUnavailable
	}
	return d, nil
}
func writeSignup(ctx context.Context, db signupguard.DB, s *signupguard.Session, id int64, d signupguard.Decision) error {
	outcome := "success"
	if s.Verified {
		outcome = "verified"
	}
	return signupStep(ctx, db, s.Policy.Mode == "observe", func() error { return s.Event(ctx, db, id, outcome, d) })
}
