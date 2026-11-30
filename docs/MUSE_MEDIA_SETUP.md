# Muse Images and Video

## Scope

This adapter connects an administrator-managed Muse2API gateway through an existing OpenAI API-key account. It does not implement Muse browser login or a native Meta account platform.

The verified reference contract is `czg86389-hub/muse2api` at commit `59c413a85eecfb2e35da5d0895db20503dae73df`. Upstream Sub2API PR #7639 is text-only; #8722 adds Meta Code images but no video. Neither is merged wholesale into this Fork.

## Account and Group

1. Configure a working Muse2API instance separately. Set an externally reachable media base URL on that provider. Keep the gateway under administrator control.
2. Add an **OpenAI / API Key** account with its custom base URL, for example `https://muse.example/v1`, and its gateway key. Never use a panel JWT or Muse browser cookie as the API key.
3. Configure explicit model mappings: `muse-image -> muse-image` and `muse-video -> muse-video`. `muse-image-1.0` is also recognized as a compatible image ID; map it to the model actually supported by the gateway. Model aliases must be mapped on the account.
4. Bind the account to an OpenAI group and enable the group's media-generation permission. Composite groups can route the models to OpenAI accounts using the existing route configuration.
5. For images, enable image-count billing and explicitly configure **all three image prices (1K/2K/4K)**. The actual returned dimensions can differ from the requested dimensions; no unconfigured tier may fall back to a guessed price. Zero is an explicit free price.
6. For video, configure the `muse-video` model's 480p/720p/1080p prices, in **USD per second**, for the resolutions you offer. Missing pricing rejects generation before contacting the provider. Existing group pricing and rate multipliers still apply.

No new database migration or platform is required.

## Workbench

Open `/image-studio` and switch between the image and video tabs. Administrators configure visibility at `/admin/image-studio` on the corresponding tab. Account/group authorization remains authoritative; workbench settings do not create provider capabilities.

- Images: one output per request, text-to-image or reference-image edits; automatic, square, landscape and portrait sizes. Native masks, GPT quality controls, streaming and asynchronous image generation are rejected. Guided edits use the existing reference-image path.
- Video: text-to-video or ordered reference images; 4-15 seconds in the workbench; 480p/720p/1080p; 16:9 or 9:16. Muse reference images are not strict first/last frames. The direct API accepts 1-15 seconds.
- For a public video alias, select the Muse protocol in its workbench override and keep the account mapping pointed at `muse-video`.
- Refresh resumes the original task. It never automatically submits another paid generation.
- Do not share a public image alias across Muse and GPT accounts in the same group. Ambiguous Muse aliases are hidden because their parameter capabilities differ.

Provider size, quality and duration instructions are requests, not a guarantee of exact generated output. The adapter does not add provider capabilities.

## API and Settlement

- `POST /v1/images/generations`: synchronous OpenAI-compatible image response.
- `POST /v1/images/edits`: multipart `image`/`image[]`, or JSON `images: [{"image_url": "..."}]`. References remain in the moderation input.
- `POST /v1/videos`: JSON with `model`, `prompt`, `duration`, `resolution`, `size` (aspect ratio) and optional ordered `images: [{"url": "..."}]`.
- `GET /v1/videos/muse_task_...` and `/content`: bound to the original user, API key and account. Status responses expose only normalized task metadata; provider result URLs are replaced by the authenticated content endpoint.
- Videos settle after successful completion through the existing deferred, deduplicated billing path, using the explicit Muse price available at settlement. Queued and failed tasks are not successful outputs. If an administrator removes that price while a task is running, settlement remains pending instead of using Grok/default prices; restore the price and query the original task again. Do not manually resubmit an ambiguous failed create without checking the provider first.
- Media downloads accept the configured provider origin or an independent public IP literal over HTTP(S), returned by the authenticated original task. Independent domain names are rejected to avoid DNS re-resolution extending the configured provider trust boundary. Special-use IP ranges (including CGNAT, documentation and transition networks) are rejected. Only `/v1/media/<filename>` paths are accepted; private/local addresses, credentials in URLs, query/fragment, encoded/traversal paths and redirects are rejected. The existing transport public-host check also remains enabled for configured same-origin hosts when the global URL allowlist is disabled. An enabled outbound allowlist still applies. Media requests carry no API key, cookies or account header overrides.
- Muse downloads stream with a 128 MiB limit (including unknown-length bodies). The workbench content relay streams directly to the browser with a 256 MiB cap instead of capturing a full video. Read failures, exceeded limits and length mismatches terminate delivery; the browser retains the original task for another download, not another paid generation.
- Image billing uses dimensions verified from the returned image bytes, not the provider's echoed request size. If the output cannot be downloaded or verified, the request fails without automatic retry or user settlement; any provider generation cost is borne by the operator. A reachable provider media URL is therefore required even when a provider unexpectedly omits requested base64 data.

## Privacy and Validation

Sub2API workbench creative content stays in the user's browser and follows `NoContentPersistence` on the internal relay. **Muse2API itself stores tasks, prompts and generated media.** Configure retention and access controls on that external service; local workbench privacy does not imply upstream zero retention.

Completed video Blobs are saved in the browser's per-user IndexedDB (`sub2api-video-studio-${userID}`). The Sub2API application does not write video files, database blobs or object-storage objects, and its video relay uses bounded streaming buffers rather than retaining the full video. Responses set `Cache-Control: no-store` and `X-Accel-Buffering: no`; reverse proxies must honor these headers or explicitly disable response caching/buffering on video content routes. Browser storage limits still apply, and clearing site data removes local videos.

The application CSP permits `media-src 'self' blob:` for local video metadata and playback. Existing custom policies are enhanced with `media-src blob:` while preserving explicit or default-inherited media sources. Directive names are matched case-insensitively; policies without media/default restrictions remain unrestricted, and a previous `none` restriction gains only Blob access. A reverse proxy that adds a separate CSP must also permit media Blobs: every delivered policy is enforced. Missing this permission can show a result-download failure even after the content request returns 200. After upgrading, reload the page and retrieve the original task; do not generate again.

The relay still consumes server bandwidth. A provider's HTTP IP media URL cannot be fetched directly from an HTTPS workbench; eliminating relay traffic requires a browser-accessible HTTPS media endpoint with suitable CORS permissions. Do not expose the provider API key to the browser to bypass this limitation.

Automated checks use fake upstream responses and browser fixtures. No real Muse credentials, paid generations, production deployment or data migration are part of this change. A real deployment still needs administrator configuration and an authorized provider smoke test.

## Failure messages and confirmation

Video errors from error/message/msg/detail/last_error are shown as plain text after URL and credential redaction, and retained only in the requesting user's IndexedDB. HTTP errors, HTTP 200 error envelopes, failed task status and JSON download errors preserve readable messages, within bounded lengths. Transient status GET failures retry at most three consecutive times against the original task; create is never automatically replayed. Previously terminal browser records cannot recover messages discarded by an older server without another explicit task query.

Investigation on 2026-11-29: the reference Muse2API app.py VideoRequest has no conversation identifier; video routes expose create and status only. engine.py generate calls reset_thread each time. Text-only replies asking for confirmation become failed tasks, not a resumable confirmation state. The reference source does not establish the supplier's deployed revision, but the observed failed responses match this behavior.

Live status compatibility: the deployed provider returns `in_progress` while generating. The adapter normalizes it to `processing`; queued/running tasks must keep polling without billing or resubmitting. After deploying this fix, choose **继续获取结果** on an interrupted record to recover its original task and obtain the final video or safe failure message. A provider reply asking to change the requested content is still a failed generation, not an actionable confirmation session.

True confirmation requires the supplier to retain a task-bound conversation, expose an awaiting-confirmation state and explicit continuation endpoint, and define expiration, idempotency and billing. Sending only a confirmation as another video request starts independent work. Until a continuation contract exists, a user choosing the suggested approach must edit the complete description and relevant references, then explicitly submit a new generation. That is a new request and does not guarantee upstream acceptance or output. Never silently accept rewritten content or bypass a refusal.

Result retrieval recovery (2026-11-30): the workbench distinguishes status lookup, video download, browser parsing and parsing timeout failures. Completed-task content GETs retry network errors and HTTP 408/429/500/502/503/504 at most twice, with five seconds between attempts. Cancellation stops retries; authorization, missing tasks and invalid media are not automatically retried. The original task remains available for explicit retrieval, and generation POSTs are never replayed. Only known local error keys are translated; arbitrary native diagnostics are not persisted or displayed. An HTTP 200 server log alone does not prove a complete transfer or successful browser parsing.
