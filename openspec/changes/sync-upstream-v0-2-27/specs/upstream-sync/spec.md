# Upstream Sync

## ADDED Requirements

### Requirement: Preserve the fork when integrating v0.2.27
The fork SHALL integrate the official release delta and preserve its private studio workflow, billing and access controls.

#### Scenario: A studio request enters moderation
- **WHEN** a private request matches a moderation rule
- **THEN** moderation completes in the request context and its creative input stays outside shared verdicts and background jobs.

#### Scenario: An administrator reviews the upgrade
- **WHEN** the release passes unit, integration, build and code review checks
- **THEN** VERSION reads 0.2.27 and historical SQL matches the fork baseline.
