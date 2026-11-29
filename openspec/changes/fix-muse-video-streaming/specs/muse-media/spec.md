## ADDED Requirements

### Requirement: Public media origins
The adapter SHALL accept HTTP(S) Muse media URLs at the configured provider origin or an independent public IP literal from the original authenticated task response, while blocking independent domain names, private/local/special-use IP addresses, redirects, URL credentials and unsafe paths. Media requests SHALL carry no provider credentials and SHALL use public-host transport validation.

#### Scenario: Independent provider media origin
- **WHEN** the completed task returns a public IP media URL under `/v1/media/`
- **THEN** status succeeds and the original task can be downloaded without another creation.

### Requirement: Streaming browser persistence
The workbench SHALL stream video bytes without server file storage or full-video buffering, preserve per-user IndexedDB storage, and retain task ownership and settlement checks.

#### Scenario: Slow or interrupted download
- **WHEN** video bytes arrive incrementally
- **THEN** initial bytes reach the browser before the upstream finishes
- **AND** size limits and read/truncation errors terminate delivery
- **AND** a failed download is not saved as a successful video and can be retried using the original task.

### Requirement: Browser video CSP
The application SHALL allow local video Blob URLs in `media-src` for metadata extraction and playback, including when upgrading an existing custom CSP. It SHALL preserve explicit or default-inherited media sources, recognize case-insensitive directive names and the first effective occurrence, leave unrestricted media unrestricted, keep enhancement idempotent and not add Blob permission to script/default sources.

#### Scenario: Completed content with a legacy CSP
- **WHEN** the original video task content is downloaded under a legacy custom policy without `media-src`
- **THEN** the emitted policy permits the Blob video to load metadata and play
- **AND** the browser can persist the completed video in its per-user IndexedDB without another paid generation.
