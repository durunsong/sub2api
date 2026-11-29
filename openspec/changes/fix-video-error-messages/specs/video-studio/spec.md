# Requirements

- Failed task messages and HTTP error messages survive gateway, workbench and browser persistence. Only named message fields are exposed; URLs, credentials, unrelated response fields and raw objects are excluded.
- Render upstream text without HTML interpretation or translation parsing. Empty messages retain the localized fallback.
- Retry transient GET status failures with a finite bound; terminal task failures stop polling and do not download or create another task. Cancellation stops retries.
- Preserve the original task ID for manual recovery. No video content on application disk, no creative messages in server logs or database, no billing changes.
- No confirmation control is offered without a supported upstream continuation contract.
- Deployed Muse `in_progress` status is normalized to a nonterminal processing state. Polling continues to the final result; an unfinished task cannot trigger download or billing.
