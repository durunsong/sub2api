# Muse streaming implementation plan

Goal: retrieve completed Muse videos through a bounded streaming relay and store them only in browser IndexedDB.
Architecture/spec: [design.md](design.md), [specs/muse-media/spec.md](specs/muse-media/spec.md). Go/Gin backend, existing Vue/Axios/IndexedDB frontend. Apply Ponytail and test-driven-development; execute inline. No commits or deployment without user authorization.

## Review focus
- Private hosts, redirects and credential leakage on cross-origin media downloads.
- Unknown-length or truncated responses that might be saved as valid videos.
- Cancellation, size limits and memory independent of video length.
- Existing task ownership, successful-only deduplicated billing and no repeated create.
- Preservation of existing browser data and Grok video downloads.

- [x] Add failing Muse origin and incremental-delivery tests in `muse_video_test.go`; implement public media validation/streaming in `muse_video.go`. Verify with `go test -tags=unit ./internal/service -run TestMuse -count=1`.
- [x] Add failing workbench streaming and real HTTP interrupted-response tests in `video_studio_test.go`; implement a streaming writer and preserve the internal credential/privacy boundary. Allow HTTP abort through recovery middleware. Verify handler, service media and middleware tests.
- [x] Verify frontend failed downloads never become successful records, preserve original task retries and Blob persistence; run video-studio tests and typecheck.
- [x] Update setup/fork documentation, run Go build/vet and relevant regression suites, inspect diff/UTF-8, obtain fresh review and record results.

## Execution evidence
- Baseline: `go test -tags=unit ./internal/service ./internal/handler -run 'TestMuse|TestVideoStudio' -count=1` passed under automatically selected Go 1.27.4.
- Completed: backend internal unit suite, build/vet, frontend suite/typecheck, real browser IndexedDB checks and independent review. Full evidence: [verification.md](verification.md).

## Production CSP follow-up
- [x] Reproduce default/legacy/custom media CSP failures with `TestSecurityHeadersAllowsVideoStudioBlobs` before the fix.
- [x] Add media Blob permission to default/example policies and middleware enhancement; preserve inherited/explicit media sources, case-insensitive directives and other security boundaries.
- [x] Run middleware/config/web/routes regressions, build/vet and browser Blob checks; complete independent review and its failing-first compatibility fixes. Record evidence; user authorized commit and push.
