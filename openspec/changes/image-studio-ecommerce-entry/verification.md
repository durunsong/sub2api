# Verification record

- Baseline: target `main` at `e0e24bb3e657ddcbdcf0ee47f479c215ae9ca112`; Node 22.23.2, pnpm 10.33.2, macOS, Chromium via Chrome channel. The API is fixture-backed.
- Standards lookup: no binding in project instructions. `git ls-remote` and GitHub API lookup for `liangwei0101/engineering-standards` returned 404; no matching commit or `CASE.md` is available. Used repository `AGENTS.md` and existing Vue/router/tab contracts.
- TDD: `StudioTabs.spec.ts` failed before the opt-in prop existed (expected `image,ecommerce,video`, got `image,video`); then passed after implementation. It also verifies the default/admin two-tab behavior and roving arrow navigation.
- `pnpm vitest run src/features/video-studio/components/StudioTabs.spec.ts src/features/image-studio/components/__tests__/ImageStudioView.spec.ts` — 2 files, 44 tests passed.
- `pnpm typecheck` — passed.
- `pnpm run lint:check` — exit 0, one existing unused-variable warning at `src/components/admin/upstreams/__tests__/UpstreamReport.spec.ts:60`.
- `pnpm run build` — passed. Existing chunk-size and mixed dynamic/static import notices; Browserslist data is stale.
- `NODE_PATH=/Users/lance/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules STUDIO_TEST_URL=http://127.0.0.1:5193 node e2e/image-studio-ecommerce-tab.cjs` — passed: direct `?tab=ecommerce`, image pane hidden, image/ecommerce/video order, keyboard navigation, fullscreen + Escape, video route refresh, 320px viewport, 0 generation calls.
- Existing `e2e/image-studio-tabs.cjs` — passed; cross-tab state, owner protection, interruption and no automatic replay.
- Existing `e2e/image-studio-navigation.cjs` — passed; menu/back-forward, saved work, interruptions, no replay and account isolation.
- Unverified: administrator route was verified via default-prop unit behavior, not an authenticated administrator browser session; English locale and dark theme were not exercised in E2E; no physical device or screen reader was used.
