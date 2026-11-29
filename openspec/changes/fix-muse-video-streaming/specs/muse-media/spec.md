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
