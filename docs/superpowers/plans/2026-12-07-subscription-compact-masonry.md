# Subscription Compact Masonry Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan. User has selected B and authorized implementation, review, and push to main.

**Goal:** Deliver the selected compact masonry purchase catalog.

**Architecture:** Restore the existing historical masonry composable and its behavioral tests, retaining the current summary disclosures. Apply compact sizing only to purchase summary cards.

**Tech Stack:** Vue 3, TypeScript, Tailwind, ResizeObserver, Vitest, existing host Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-subscription-compact-masonry-design.md`

## Global Constraints

- No dependency installation, backend changes, payment changes, or production deployment.
- Keep 16px gaps, original responsive column rules, full titles, DOM order, and default renewal/confirmation appearance.
- Work in an isolated checkout; preserve the primary checkout's unrelated edits.

## Review Focus

- Dynamic disclosure expansion must not overlap adjacent cards.
- Filtering to zero/one/two plans must reset geometry and restore correctly.
- Hidden containers, sidebar resizing, and mobile breakpoints must reflow without loops.
- Missing ResizeObserver must leave a usable grid; teardown must cancel queued work.
- Compact style must not affect non-purchase callers or purchase data/events.

## Task 1: Restore shortest-column layout and apply compact purchase styling

- [x] Restore historical behavioral layout tests in `frontend/src/views/user/__tests__/PaymentView.spec.ts`; add no-observer fallback coverage. Run the focused suite and observe missing-position failures.
- [x] Restore `frontend/src/composables/useSubscriptionPlanMasonry.ts`; integrate wrappers/ref in `PaymentView.vue`; keep original responsive grid classes as fallback.
- [x] Apply summary-only spacing/type changes in `SubscriptionPlanCard.vue` and purchase-only spacing in `TokenQuotaSummary.vue`. Keep existing default-card and payment-event tests.
- [x] Add `frontend/e2e/subscription-plan-layout.cjs` using mocked HTTP and actual Vue components to verify geometric gaps, expansion, filter round trips, widths, compact/default sizing, dark mode and safe selection.
- [x] Run focused Vitest, full frontend tests, typecheck, scoped ESLint, build, browser checks, UTF-8 and diff checks. Update the Fork documentation.
- [x] Request independent read-only review; resolve actionable findings and rerun affected checks. Commit only task files, push `HEAD:main` without force, and verify remote SHA.

## Execution record

- Baseline: `70cfd4971`, equal to fetched `origin/main`; primary checkout has unrelated image-studio edits.
- Decision: reuse historical layout logic instead of adding a dependency; retain current disclosure summaries and make only their purchase rendering compact.

- RED: restored layout tests failed on absent top/left; browser compact-padding check failed (24px vs 18px). GREEN: 68 focused tests passed.
- Verification: pnpm test:run passed 462 files / 3930 tests; pnpm typecheck, scoped ESLint, pnpm run build, browser layout checks, detector and diff checks passed. Build has existing large-chunk and stale Browserslist warnings.
- Independent review: no Critical/Important findings. Minor test coverage suggestion resolved by asserting 32px purchase price and actual renewal defaults (24px padding / 20px title / 36px price). No production changes resulted from review.
- Remote main advanced with unrelated image-studio fix a3c97cdc2; rebase before push and repeat integration checks.

- Final integration: rebased without conflicts onto a3c97cdc2; pnpm test:run passed 462 files / 3939 tests; pnpm run build and the complete browser acceptance script passed again.
