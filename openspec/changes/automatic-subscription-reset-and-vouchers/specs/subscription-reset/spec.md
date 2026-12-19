## ADDED Requirements

### Requirement: Automatically consume subscription reset cards
A user subscription MUST store an automatic reset preference that defaults to disabled.

When enabled, a qualifying API request encountering an expired subscription or exhausted subscription period quota MUST atomically consume one available reset card.

The reset MUST restart the subscription using the card validity snapshot, clear all daily, weekly, and monthly USD and token usage, and record the automatic reset.

Natural daily or weekly window refresh MUST NOT consume a card.

If no card is available, existing rejection behavior MUST remain.

#### Scenario: Enabled subscription quota is exhausted
- **WHEN** a request finds an enabled subscription at a quota limit and an available reset card
- **THEN** exactly one card is consumed, the period restarts from consumption time, quota usage resets, history is recorded, and the request proceeds with refreshed state

#### Scenario: Disabled or cardless subscription reaches a limit
- **WHEN** an enabled condition is false or no reset card is available
- **THEN** the request receives the existing quota or expiry rejection and no card/history is changed

#### Scenario: Concurrent requests reach exhaustion
- **WHEN** multiple requests concurrently try to restart the same subscription
- **THEN** locking and idempotency permit at most one card consumption for the exhausted period

### Requirement: Redeem reset card vouchers
Administrators MUST be able to create reset card vouchers with a subscription group and validity snapshot.

Redemption MUST grant exactly one card to the redeemer's existing subscription in that group without extending its term.

Redemption MUST fail without consuming the code if that subscription does not exist.

#### Scenario: User redeems a valid voucher
- **WHEN** the user has an existing subscription for the configured group
- **THEN** redemption grants one matching reset card and leaves subscription expiry unchanged

#### Scenario: User lacks matching subscription
- **WHEN** the user redeems a reset card voucher without a matching subscription
- **THEN** redemption returns a clear error and the voucher remains redeemable
