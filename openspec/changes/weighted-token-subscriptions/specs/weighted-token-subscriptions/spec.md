## ADDED Requirements

### Requirement: Explicit model normalized quota
The system SHALL require a baseline model with multiplier 1, a positive integral purchase token amount and positive finite exact-model multipliers. Unknown models SHALL be refused before upstream execution.

#### Scenario: Four-times model
- **GIVEN** total 100000000, baseline consumption 80000000, Flash multiplier 4
- **THEN** baseline remaining is 20000000 and Flash remaining is 80000000.

### Requirement: Permanent cumulative entitlement
Token subscriptions SHALL remain valid without expiry, SHALL NOT refresh periodically and SHALL add a purchased pack on each unique successful purchase/redemption/assignment.

#### Scenario: Duplicate purchase fulfillment
- **WHEN** one order is fulfilled twice
- **THEN** its original quota grant exists once.

### Requirement: Atomic metering and exhaustion
Single/batch billing SHALL debit normalized tokens exactly once while retaining original usage. Exhausted subscriptions SHALL deny new requests.

#### Scenario: Mixed usage
- **WHEN** the remaining 20000000 baseline units are consumed by 80000000 Flash tokens
- **THEN** quota remaining becomes zero and subsequent requests are refused.

### Requirement: Complete interfaces and safe refunds
Admin configuration SHALL load real model candidates; purchase and subscription pages SHALL disclose permanent quota and remaining model equivalents. Refund SHALL revoke only its source quota transactionally, with force confirmation when consumed. Existing term subscriptions SHALL retain their behavior.
