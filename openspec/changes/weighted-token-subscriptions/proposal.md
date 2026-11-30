# Weighted Token subscriptions

## Why
Offer permanent prepaid token subscriptions whose model consumption is normalized to a configured baseline, rather than USD or periodic limits.

## What Changes
- Group subscription configuration includes a baseline model, tokens per purchase and exact model multipliers, populated from existing model discovery.
- Permanent subscription grants accumulate with purchase, redemption and administrator assignment; no periodic refresh or reset cards for this mode.
- Actual input/output/cache tokens debit baseline units transactionally and idempotently. Exhaustion prevents new requests.
- Administrator, purchase and user interfaces show the quota and per-model remaining tokens.

## Impact
Group configuration, subscription persistence/lifecycle, payment/refund and redemption, gateway admission, single/batch billing, DTOs, Vue forms/cards and tests. Existing term subscriptions are preserved. Additive migration only; no production migration, deployment, commit or push is authorized.
