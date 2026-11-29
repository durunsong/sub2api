# Verification (2026-11-29)

## Scope and diagnosis

The newest investigated Muse task returned HTTP 200 with terminal failed status, no media result, and a text-only question asking whether to apply the suggested change. Sub2API had discarded the provider error fields; a separate transient status failure also became a generic workbench lookup failure. The exact original transient 502 cause was not established. Reference Muse2API video generation resets its thread and exposes no video confirmation/continuation contract. This patch does not claim to repair the supplier's media generation or invent a confirmation endpoint.

## Changes

- service/muse_video.go and video_public_message.go: preserve allowlisted error prose, remove URLs/credential values, return a log-safe typed error, and handle HTTP 200 error envelopes and bounded JSON media download errors.
- handler/grok_media.go, video_studio.go and video_studio_stream.go: propagate safe messages to API clients and the workbench. Keep video streaming, ownership and billing unchanged; only small JSON errors use a bounded in-memory buffer.
- handler/ops_error_logger.go: honor media privacy context both while capturing and after the route returns. Direct Muse calls now set that context before content handling.
- frontend video-studio API/types/tasks/composable/VideoEntry: persist upstreamMessage in the existing per-user record, display as text without HTML/i18n interpretation, parse JSON error Blobs, preserve JWT refresh, and retry only transient status GETs up to three consecutive times.
- Fork/setup documentation and regression tests updated. No dependency, schema or deployment change.

## Failing-first evidence

Observed failures before each corresponding fix: missing task message in service/handler/API/record; first transient lookup rejection; JSON download error lost as invalidVideo; HTTP 200 missing-ID message and upstream download message lost; late privacy context still captured the response; all-status Blob handling accepted 401; custom lowercase header credentials leaked through Header.Get. Tests then passed after the respective changes.

## Completed checks

- Final backend command: `go test -tags=unit ./internal/... && go build ./... && go vet ./...` completed with exit 0. The test output was captured in a temporary local log and inspected; all internal packages passed (unchanged packages may use Go test cache).

- Targeted Go tests: Muse, VideoStudio, VideoPublicMessage, Ephemeral privacy and Ops tests passed.
- Targeted frontend + shared API tests: 73 passed, including retry/abort bounds, create errors, literal HTML/i18n-looking text, terminal failures, download errors and JWT refresh routing.
- pnpm test:run: 448 files / 3,670 tests passed on final frontend source.
- pnpm typecheck: passed.
- pnpm build: passed. Existing Browserslist age and chunk-size notices remain.
- ESLint on changed frontend files: passed.
- git diff --check and UTF-8/no-BOM/no-replacement-character checks: passed.
- Independent read-only review: three findings fixed (Ops capture, download JWT refresh, raw custom-header redaction); final review reported no outstanding important findings.

## Boundaries

At the initial delivery of the message-propagation fix, no paid generation had been submitted and production had not yet been deployed or re-accepted. Old terminal browser records cannot recover messages already discarded by the previous version automatically. Real conversation continuation requires the upstream supplier's API and billing/idempotency contract. External provider/proxy retention is outside this code's guarantees.

## Deployment follow-up: deterministic status failure

After confirming deployment of b9e613ae, a single authorized four-second neutral video test reproduced the failure: creation and early status requests returned 200, then four status requests returned 502. A read-only provider query showed `status: in_progress`, `result: null`, `error: null`. The adapter rejected that state because the reference source used `processing`. The same original task later completed upstream in 92.3 seconds; the browser had already stopped polling.

- Added a service regression using the observed state and extended the handler lifecycle regression through an in-progress response and a terminal failed response. Before the fix, both failed (`invalid Muse task status`; expected HTTP 200, actual 502).
- Normalize only the observed `in_progress` alias to `processing`. Retain strict task ID/state validation, no download or billing until completion, and safe final failure messages.
- Focused Muse/VideoStudio/VideoPublicMessage/GrokVideo service and handler tests passed. Video frontend regression: 9 files / 39 tests passed; existing Browserslist age notice only.
- Independent read-only review found no release-blocking issues. Fresh `go test -tags=unit ./internal/... && go build ./... && go vet ./...` completed with exit 0. Diff and UTF-8/no-BOM/no-replacement-character checks passed.
- Recovering the original test after provider completion succeeded: 1280×720, 4 seconds, about 0.6 MB. Reload preserved the browser Blob video, and playback reached 4 seconds with `ended: true` and no media error. Only one usage row exists. The owner confirmed retaining $0.30/second for all three resolutions, producing $1.20 for this test. The stale $0.05/second group display name was corrected through the admin UI; actual pricing was unchanged.
- Pushed code commit `cdc4bbb9d` to main and built the production image from that exact commit. Validated database/Compose backups, then replaced only the application container using the existing Compose configuration with the new image tag. Kept the old image and a rollback path; PostgreSQL and Redis were not recreated. The application reports commit `cdc4bbb9d`, Docker health is healthy, and `/health` returns `{"status":"ok"}`.
- After deployment, the browser loaded the Muse model with the corrected price label and played the persisted 4-second Blob video without a media error. The paid test was created before deployment and recovered without a second creation; live `in_progress` was captured before the fix and covered by failing-first service/handler regressions, not by another paid post-deployment generation.

## Follow-up acceptance on the deployed fix

On 2026-11-29 at 19:07 (Asia/Shanghai), after the owner reported continued problems, a new four-second neutral video test was submitted on deployed commit `cdc4bbb9d`. A read-only upstream check observed `in_progress` while the application continued returning HTTP 200. The entire workflow completed automatically without manual resume: one create request, 25 successful status requests, and one successful content request. The final content response completed at 19:09:25. Reload retained the 1280×720, four-second, approximately 0.5 MB Blob video; playback reached four seconds with `ended: true` and no media error. Exactly one usage row charged $1.20 at the owner-confirmed $0.30/second.

Before that acceptance test, the running container had not changed since 18:54:49, and no video creation/status requests newer than the earlier test were found. Four unauthenticated catalog/config requests at 19:01 cannot by themselves establish the reported user's failure. The current normal generation path is verified, but diagnosing a different reported failure still requires its visible error, task, or reproduction details. No additional runtime-code change was made during this follow-up.
