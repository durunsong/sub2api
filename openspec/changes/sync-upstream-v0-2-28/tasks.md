# v0.2.28 Implementation Plan

**Goal:** Integrate the pinned release and preserve fork features.
**Architecture:** Three-way file integration from v0.2.27; inline execution followed by independent review.
**Spec:** design.md and specs/upstream-sync/spec.md.

## Review Focus

Kiro and cross-platform scheduling; private requests and Gemini conversation caches; image fallback/auditing; payment recovery and token/reset-card idempotency; balance notification real charged amounts.

- [x] Verify tags, workspace, custom feature inventory and baseline regressions.
- [x] Integrate source/tests and resolve conflicts; review all overlapping paths.
- [x] Add failing regressions for discovered integration defects and apply minimal fixes.
- [x] Run frontend/backend checks and isolated database regressions; record evidence.
- [x] Complete independent review, fix blockers, update maintenance docs and encoding checks.
- [x] Prepare the reviewed and verified delivery for commit and origin/main push. Commit, fast-forward, push and remote SHA confirmation follow this record; the delivery response records their actual outcome.
