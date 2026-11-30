# Design

## Confirmed decisions
User confirmed on 2026-11-30: 100,000,000 baseline tokens minus 80,000,000 leaves 20,000,000; at 4x, Flash can use 80,000,000 tokens. New subscriptions are permanent and repurchases add quota.

## Goals and boundaries
Complete configuration/discovery, purchase/redemption/assignment, debit/admission, refund safety and truthful quota display. Reuse Go/Ent/PostgreSQL and Vue; no dependency additions or changes to existing term subscriptions, wallet charging or raw usage statistics. No production changes.

## Approach
Extend existing subscription groups using token_quota = {enabled, total_tokens, base_model, model_multipliers}. Multipliers mean raw model tokens available per one baseline token (base must equal 1). Exact model IDs, positive finite multipliers, no wildcard or implicit fallback. Existing group model discovery supplies choices. Keep subscription_type=subscription for existing routing. Group mode and baseline cannot change once subscriptions exist; multipliers affect future usage only; pack size changes affect future grants only.

Add token_quota_total and token_quota_used NUMERIC(24,8) columns to user_subscriptions. Persist grant source and amount in a unique-source ledger. Grant and user subscription updates share the existing transaction and locks; payment/redeem source replay never grants twice. Permanent subscriptions do not issue/consume reset cards or reset their quota on day/week/month/expiry maintenance.

Meter raw input + output + cache creation + cache read from already disjoint usage fields. Divide by configured multiplier using existing decimal arithmetic, round up to 8 decimal places to prevent free tiny requests. Save the resulting baseline debit in the usage command and include it in new-mode idempotency fingerprints. Single and batch transactions apply it with existing dedup, clamping entitlement usage to the purchased total so previously admitted excess never becomes debt against a future pack. Retain actual raw token counters and USD cost statistics. Remaining quota is max(total-used,0); previously admitted requests finish normally, so raw usage can exceed entitlement and the excess is not debt. New requests use authoritative quota state and fail closed on read errors. This follows the existing post-request settlement boundary, not a promise of stopping an in-flight stream at the last token.

Refund holds up to the original grant amount from remaining entitlement before calling the gateway and records the exact amount in the grant ledger. If remaining entitlement is smaller than the grant, the existing explicit force confirmation is required; forced refund removes only the remaining amount and preserves used statistics. Pending refunds retain the hold; failed refunds restore the exact held amount once. Finalization and ledger updates are idempotent, never change dates, and never create negative entitlement or reset cards.

## Interfaces
Go: domain.TokenQuotaConfig, service.TokenQuotaConfig alias; Group.TokenQuota; UserSubscription.TokenQuotaTotal/TokenQuotaUsed. JSON: token_quota, token_quota_total, token_quota_used, token_quota_remaining, is_token_quota. UsageBillingCommand.SubscriptionTokens float64 (baseline debit).

## Alternatives
Converting USD limits would tie tokens to model pricing and corrupt raw statistics. A separate subscription product system would duplicate purchasing/authorization. The selected extension shares existing flows while separating units explicitly.

## Verification
Tests cover 100m/80m/4x, fractions, invalid models/multipliers, no reset, cumulative/idempotent grants, duplicate and batched billing, exhausted admission and refund boundaries; UI component tests, typecheck/lint/build, Go tests/build and isolated PostgreSQL integration tests. Check UTF-8/BOM and preserve pre-existing image-studio edits.

## Tooling
OpenSpec CLI is unavailable in this environment; artifacts follow the existing repository format and are validated structurally without installing dependencies.
