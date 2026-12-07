## ADDED Requirements

### Requirement: Image tasks survive navigation in the same application
The system SHALL retain one lazy image studio session per Vue application, independently of the routed view's lifetime.

#### Scenario: Navigate away while generating and return
- **WHEN** a user leaves the studio through client-side navigation and returns
- **THEN** the same tasks, request signals, queue and draft remain available without initialization or billable replay

#### Scenario: A batch completes while its view is absent
- **WHEN** an active request finishes while the user is on another menu
- **THEN** queued requests continue under the existing concurrency limit and successful images are saved to the original user's IndexedDB
- **AND** returning displays saved results or retained unsaved results if local storage failed

### Requirement: Session ownership preserves cancellation and isolation
The system SHALL stop old work on explicit cancellation, logout, account change or application disposal.

#### Scenario: Account changes away from the studio
- **WHEN** the authenticated user changes or logs out while the studio view is absent
- **THEN** old requests are aborted synchronously, old responses cannot save into the new user's history and old in-memory content is cleared

#### Scenario: User cancels after returning
- **WHEN** the user returns and cancels a task
- **THEN** its original request is aborted and no replacement generation is issued

#### Scenario: Application ends or reloads
- **WHEN** the application unmounts
- **THEN** requests, owner lock, database, broadcasts and event listeners are disposed
- **AND** a fresh application never automatically replays stored unfinished image tasks

#### Scenario: Another tab observes a navigating owner
- **WHEN** the task-owning tab navigates to another menu
- **THEN** its Web Lock remains active and other tabs do not mark its task interrupted

#### Scenario: Another tab replaces the login
- **WHEN** shared browser credentials change to another account or are removed
- **THEN** the background queue stops and private content is not submitted with another user's token
- **AND** an old response or authentication error cannot replace or clear the new login

#### Scenario: New account has no draft
- **WHEN** the user changes and the new account has no saved draft
- **THEN** generation parameters reset to their defaults, including one image per submission
- **AND** an existing new-account draft overrides those defaults

#### Scenario: Focus after logout
- **WHEN** an unauthenticated user focuses the application after previously visiting the studio
- **THEN** the image session does not request an authenticated catalog or trigger login redirection
