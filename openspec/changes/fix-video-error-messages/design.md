# Design

Allowlist message fields (msg, message, error, detail, last_error), deduplicate readable strings, redact URLs/hosts, credential patterns and actual request credentials before bounded UTF-8 output. Error types keep generic Error() text to avoid logging creative content. The gateway and studio DTO expose message; the browser stores upstreamMessage independently of translated error keys and renders text only. Retry only transient status GETs, at most three consecutive retries, abort-aware; never retry create or auto-confirm. Keep ownership, successful-only billing, streaming and IndexedDB isolation unchanged.

Muse2API VideoRequest has no conversation identifier or confirm route; generate resets the thread. Text-only confirmation is currently a terminal upstream failure. Real continuation requires upstream task-bound conversation retention and an explicit user-confirm API. Do not infer confirmation from prose or automatically approve rewritten requests.

OpenSpec CLI is unavailable; use existing repository artifact conventions without installing tooling. Prior user fix/push authorization remains effective.

Live follow-up: the deployed supplier uses `in_progress` while the reference uses `processing`. Preserve the explicit state allowlist and normalize this observed alias before status validation. This fixes the deterministic 502 that exhausted the GET retry budget before final failure messages or videos became available. No extra retry budget or paid creation is needed.
