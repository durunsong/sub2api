# Verification record

Date: 2026-11-30. All database runs used isolated Docker PostgreSQL/Redis fixtures; no deployment configuration or production database was used.

## Covered behavior

- 100,000,000 baseline tokens, 80,000,000 used, Flash multiplier 4: 20,000,000 baseline / 80,000,000 Flash remaining.
- Exact public-model admission, unknown and ambiguous duplicate-model refusal, request-time multiplier snapshot through asynchronous usage workers, per-turn WebSocket quota checks.
- Raw input/output/cache counters remain disjoint; fractional normalized debit, zero-dollar debit, single/batch dedup and quota cap preserve future packs from debt.
- Permanent validity, no automatic/manual quota resets, additive purchases/assignments/redemptions, frozen order/code amount and exactly-once grant.
- Concurrent first grants serialize by user/group advisory lock. Existing wallet row locks do not block top-ups.
- Refund force requirement, unused quota hold/removal and idempotent exact restoration. PostgreSQL verifies total=used=0.00000102 after forced refund from a 100,000,000 pack.
- Existing term subscription, reset card, renewal and redemption reduction regressions.
- Configuration model discovery and editing; admin/user subscription/purchase/redemption views; Chinese/English locale completeness; desktop and 390px component smoke preview.

## Commands and evidence

- `cd backend && go build ./... && go vet ./...`: passed.
- `cd backend && go test -tags=integration ./internal/repository -count=1`: complete repository suite passed (26.368s), including real database migrations, concurrent grants, refunds, weighted single/batch usage and existing repository suites.
- `cd frontend && pnpm run test:run`: 451 suites / 3737 tests passed.
- `cd frontend && pnpm run build`: passed locale check, vue-tsc and Vite production build. Existing Browserslist age, mixed import and chunk-size notices remain nonfatal.
- `cd backend && go test -p 1 -tags=unit ./internal/...`: complete unit suite passed, then the final post-review rerun passed again. Focused gateway, WebSocket, refund and admission tests also passed.
- `cd frontend && pnpm run typecheck` and ESLint over the changed frontend files: passed. Final UI boundary suite: 6 files / 57 tests passed.
- Last encoding check covered 125 changed/new files, including the setup guide and verification artifacts.
- Changed/new UTF-8 text files checked for decoding errors, BOM and U+FFFD; no issues. `git diff --check` passed.

## Review findings resolved

Independent review found and fixed duplicate JSON model ambiguity, per-turn WS admission, asynchronous billing snapshot retention, rejected media/tool billing, user/subscription lock inversion, fractional refund precision and cancelled-order late-payment immutability. Compatibility fixtures/API contract snapshots were updated for additive fields. A timing-sensitive SQL instrumentation test failed under parallel compiler load; its isolated rerun passed, and the complete unit rerun uses `-p 1`.

## Operational boundary

The initial implementation performed no dependency installation, commit, push, production migration or deployment. The subsequent user-authorized review includes committing and pushing the verified changes; production migration and deployment remain outside this task. The existing post-response settlement boundary allows already-admitted concurrent/streaming work to finish; excess is absorbed and not charged to later packs. Setup and upgrade notes are in `docs/TOKEN_QUOTA_SUBSCRIPTIONS.md`.


## Pre-push review (2026-11-30)

The user requested independent review and authorized commit/push after verification. Two reviewers traced billing/admission and subscription/payment/refund lifecycle separately.

Review exposed and regression tests reproduced these additional cases:

- WebSocket first frames bypass the subsequent-turn hook: a saturated drop-policy worker queue could discard their usage.
- A later HTTP-bridge turn retried on another upstream attempt must retain that logical turn's frozen multiplier, even when transport turn numbering restarts.
- Cyber-policy error usage must retain the admitted token multiplier in its detached worker rather than recalculate from a refreshed or connection-old group.
- Native Gemini model-list resource names need the `models/` prefix removed at the listing comparison boundary for exact public IDs.
- Restricted administrators with `subscriptions.read` need the permanent-mode flag and token totals; write-only credentials still receive only the subscription ID and no associated group/user data.

The first three newly added red tests reproduced dropped first-turn usage, empty Gemini lists, and missing scoped subscription fields. The Cyber regression independently reproduced an 80-token request incorrectly debited at a later multiplier (40 instead of the frozen 20).

Fresh pre-push baseline: backend unit/build/vet passed; isolated repository integration suite passed (41.040s); frontend 451 suites / 3737 tests and production build passed. Post-fix targeted Gemini/scoped-administrator tests passed. The complete WS/Cyber targeted suite passed (3.535s), including actual billing commands under saturated queues and HTTP-bridge retries. The retry regression failed with debits [12, 12] before the fix and passes with [12, 3] afterward; changing the multiplier again before retry cannot reprice the admitted turn. The final implementation explicitly passes the billing context into Cyber recording, avoiding mutation of a shared Gin request. ESLint over all 29 changed frontend files passed again.


Final post-fix validation: `go test -json -p 1 -tags=unit ./internal/...` passed all 57 packages with tests (zero failed test/package events), followed by successful `go build ./...` and `go vet ./...` in the same command chain. All 131 changed/new text files passed UTF-8 decoding, BOM and replacement-character checks; `git diff --check` passed. Independent follow-up review confirmed the WS retry and Cyber context fixes have no remaining blocking finding.


## New-group custom model entry regression (2026-12-01)

New groups only receive platform default candidates before accounts can be linked. The quota editor previously required candidate membership, so a GLM baseline could not be configured. Both model selectors now support searchable exact-ID entry through the existing Select component; missing/failed discovery is advisory. Exact-ID syntax and the 500-model cap remain enforced, and adding an existing model preserves its multiplier. No backend, billing, dependency, migration or deployment changes.

RED: the new real-dropdown cases failed on the original editor because no searchable/custom entry was available with small, empty or failed candidate lists; invalid manual IDs also lacked feedback. GREEN: all 8 editor tests passed. The group creation regression now configures the editor controls and verifies the submitted 100,000,000-token GLM pack with multipliers 1/5/2/6, then verifies the next create dialog resets the configuration. Both focused suites passed (17 tests).

Frontend `pnpm run test:run` passed 451 suites / 3765 tests. Explicit ESLint over the five changed Vue/TypeScript files passed. `pnpm run build` passed locale completeness checks, vue-tsc and Vite production compilation. Existing Browserslist age, mixed import and chunk-size warnings were non-blocking. All nine changed text files passed strict UTF-8 decoding, BOM and replacement-character checks; `git diff --check` passed. No live upstream credentials or production deployment were used; upstream model availability still depends on the linked account and mappings.


## Dropdown dismissal inside dialogs (2026-12-01)

The shared Select listened for outside clicks during bubbling, but BaseDialog and teleported dropdowns stop that propagation. Clicking dialog content or another selector therefore left the previous dropdown open. Registering and removing the same listener in capture phase fixes dismissal without changing dialog propagation, option selection, search or billing.

A new integration suite uses real BaseDialog and Select components. Before the fix, both outside-click and switching-selector checks reproduced an expanded dropdown instead of a closed one. Afterward, all four cases passed, including search/selection and Escape closing the dropdown before the dialog. Tests target the focused search input to avoid querying a prior dropdown still finishing its leave transition.

Verification: focused Vitest run passed 5 suites / 29 tests; `pnpm run test:run` passed 452 suites / 3769 tests, including the final four dialog cases. `pnpm run build` passed locale completeness, vue-tsc and Vite compilation; existing Browserslist, mixed-import and chunk-size warnings remain non-blocking. Explicit ESLint on the component and new test passed. Final five-file UTF-8/BOM/replacement-character checks and `git diff --check` passed. No deployment or live browser session was performed.
