# Verification record

- Baseline: `main` at `e0e24bb3e657ddcbdcf0ee47f479c215ae9ca112`; Node 22.23.2, pnpm 10.33.2, macOS, Chromium via Chrome channel; fixture-only API, no real image generation or billing.
- Standards lookup: project binding was not present. `git ls-remote` and GitHub API lookup for `liangwei0101/engineering-standards` returned 404; no commit SHA or matching `CASE.md` can be verified. Applied repository `AGENTS.md`, existing component contracts and tests instead.
- `pnpm vitest run src/components/common/ImageLoadingSkeleton.spec.ts src/features/image-studio/components/__tests__/BlobImage.spec.ts src/features/prompt-library/PromptLibraryDialog.spec.ts src/features/video-studio/components/VideoMedia.spec.ts src/features/image-studio/components/__tests__/ImagePreview.spec.ts src/features/image-studio/components/__tests__/ResultBatch.spec.ts` — 6 files, 17 tests pass (after final stale-event test; rerun before PR).
- `pnpm typecheck` — passed.
- `pnpm run lint:check` — exit 0, one existing warning in `src/components/admin/upstreams/__tests__/UpstreamReport.spec.ts:60` (`api` unused).
- `pnpm run build` — passed, including locale completeness; existing chunk-size and mixed dynamic/static import notices, plus stale Browserslist data.
- `NODE_PATH=... STUDIO_TEST_URL=http://127.0.0.1:5192 node e2e/image-studio-motion.cjs` — passed fixture checks; 5 generation calls are deliberate scenario setup, no retries/replays; no page errors.
- `NODE_PATH=/Users/lance/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules STUDIO_TEST_URL=http://127.0.0.1:5192 node e2e/image-studio-panels.cjs` — passed desktop independent scroll, low-height header and mobile single-scroll checks; no page errors.
- `NODE_PATH=/Users/lance/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules STUDIO_TEST_URL=http://127.0.0.1:5192 node e2e/image-studio-loading-feedback.cjs` — passed actual `/image-studio` route with malformed local image fixture and retry; generation endpoint called exactly once (retry did not resubmit).
- Existing `e2e/image-studio-preview.cjs` fails at line 96 on both this branch and a clean worktree at the exact baseline SHA: expected header visible after Escape, actual false. This is a reproducible baseline failure and was not weakened or altered. The script therefore does not provide passing end-to-end preview evidence for this Change.
- No physical mobile device, screen reader, or real upstream was used. Focused E2E fixtures do not exercise actual paid services.
