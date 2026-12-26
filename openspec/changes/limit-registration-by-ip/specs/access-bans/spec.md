## ADDED Requirements

### Requirement: Effective rules
The list SHALL filter active permanent and strictly unexpired rules before counting and pagination.

#### Scenario: Mixed rules
- **WHEN** effective is selected
- **THEN** inactive and expired rules are excluded, while active alone still includes expired rules

### Requirement: Registration policy
Only administrators SHALL configure a rolling limit on successful self-service creations per trusted IP, disabled by default.

#### Scenario: Concurrent registrations
- **WHEN** more accounts than allowed attempt registration from one address within the window
- **THEN** at most the configured number commit and rejected clients receive only a generic contact-admin error

#### Scenario: Independent requests
- **WHEN** a different address registers, the window expires, or a transaction rolls back
- **THEN** the previous attempt does not consume that registration slot
