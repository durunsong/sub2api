# Integration design

Use upstream v0.2.27 as the common file baseline for three-way integration. Previous syncs are single commits, so a normal history merge would reintroduce older differences. The release contains 239 commits and 461 changed paths; 133 overlap fork changes. Work in an isolated branch.

Keep deployment configurations and environment examples unchanged. New optional compression and Simple isolation use application defaults until explicitly configured. Preserve historical SQL byte-for-byte; deliver the new Ollama monitor migration alongside existing migrations with the same numeric prefix, without executing production migrations. Upgrade existing DOMPurify/vue-i18n dependencies to release versions; preserve HEIC/TIFF dependencies.

Preserve Kiro platform/credits/cache/429/stickiness and Wire order; XorPay instance verification and idempotency; Access Ban; term quotas/reset cards; permanent token allocation/refunds/settlement; balance floor and real charged amount notifications. Late verified payments use existing fulfillment transactions and currency precision.

NoContentPersistence must cover new Gemini conversation caches, auditing, error logs and image inputs. Preserve composite image routing, video ownership and once-only settlement, group batch sorting, guides, branding and purchase masonry.

Acceptance: frontend Vitest/typecheck/lint/build; backend unit/build/vet and isolated PostgreSQL/Redis regression for accounting/cache paths; no historical migration changes or fork-only deletions; UTF-8/BOM/conflict checks and git diff --check; independent review without unresolved blocking findings; pushed remote SHA matches the delivered commit.

The OpenSpec CLI is unavailable locally. Use the repository's existing spec-driven artifact format without installing tooling. The user has authorized integration, review, commit and push. Planning follows the writing-plans principles and execution stays in this session.
