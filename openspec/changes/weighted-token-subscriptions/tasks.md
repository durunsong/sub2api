# Weighted Token Subscription Implementation Plan

**Goal:** Deliver permanent model-normalized Token subscriptions end to end.
**Architecture:** Existing subscription flows with additive configuration, entitlement columns and source grant ledger.
**Tech Stack:** Go, Ent, PostgreSQL, Vue, TypeScript.
**Spec:** design.md and specs/weighted-token-subscriptions/spec.md.

## Constraints
No new dependencies, production migrations or deployment. The initial implementation excluded Git mutations; the user subsequently authorized commit and push after review. Preserve existing working edits. Each implementation task uses a failing behavioral test before its implementation.

## Tasks
- [x] 1. Config and persistence: domain.TokenQuotaConfig, group schema/repository/admin validation/DTO, user entitlement schema, migration and generated Ent. Test malformed configs and immutable mode/baseline.
- [x] 2. Lifecycle: transactional/idempotent additive grants, purchase/redemption/assignment, permanent admission and reset prevention, refund ledger. Test repeat, concurrency, rollback and consumed refund.
- [x] 3. Metering: decimal fold, usage command, single/batch SQL, gateway model validation and authoritative exhaustion. Test 4x, rounding, free-dollar cost and dedup.
- [x] 4. UI: reusable model-backed quota editor, admin/user/purchase displays, Chinese/English and mobile accessibility. Test fetching, serialization, balance equivalents and old subscriptions.
- [x] 5. Review/verification: focused and broader Go/Vitest suites, typecheck/lint/build, isolated database coverage, UTF-8/BOM/diff checks, setup document and Fork notes.

## Review focus
- Model aliases and protocol normalization must not bypass configured quota.
- Batch worker and zero USD requests must debit.
- Existing users never gain or lose entitlement through configuration edits.
- Replay/late billing/refunds and purchase concurrent with consumption preserve totals.
- Existing reset cards and historical subscriptions remain unchanged.
