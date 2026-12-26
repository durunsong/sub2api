package repository

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net/netip"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// Empty digest means no policy applies. Never persist the raw client address.
func registrationPolicy(ctx context.Context, client *dbent.Client) (string, service.RegistrationLimit, error) {
	ip, public := service.RegistrationIP(ctx)
	if !public {
		return "", service.RegistrationLimit{}, nil
	}
	policy, err := service.GetRegistrationLimit(ctx, NewSettingRepository(client))
	if err != nil || !policy.Enabled {
		return "", policy, err
	}
	addr, err := netip.ParseAddr(ip)
	if err != nil || addr.Zone() != "" {
		return "", policy, service.ErrRegistrationUnavailable
	}
	return fmt.Sprintf("%x", sha256.Sum256(addr.Unmap().AsSlice())), policy, nil
}

// Called after taking the per-address transaction lock. statement_timestamp()
// starts after lock acquisition, not when an outer invitation transaction began.
func checkRegistrationLimit(ctx context.Context, client *dbent.Client, digest string, policy service.RegistrationLimit) error {
	rows, err := client.QueryContext(ctx, `
		SELECT 1 FROM registration_ip_events e JOIN users u ON u.id = e.user_id
		WHERE e.address_hash = $1 AND e.registered_at > statement_timestamp() - $2 * INTERVAL '1 hour'
		  AND u.deleted_at IS NULL
		LIMIT 1 OFFSET $3`, digest, policy.WindowHours, policy.MaxAccounts-1)
	if err != nil {
		return err
	}
	defer rows.Close()
	// A row at the configured position means the last slot has already been taken.
	if rows.Next() {
		return service.ErrRegistrationUnavailable
	}
	return rows.Err()
}

func recordRegistration(ctx context.Context, client *dbent.Client, id int64, digest string) error {
	// Bound cleanup work and avoid contending with other registrations.
	_, err := client.ExecContext(ctx, `
		WITH removed AS (
			DELETE FROM registration_ip_events WHERE user_id IN (
				SELECT user_id FROM registration_ip_events
				WHERE registered_at <= statement_timestamp() - $3 * INTERVAL '1 hour'
				ORDER BY registered_at LIMIT 100 FOR UPDATE SKIP LOCKED
			)
		)
		INSERT INTO registration_ip_events (user_id, address_hash) VALUES ($1, $2)`, id, digest, service.MaxRegistrationWindowHours)
	return err
}
