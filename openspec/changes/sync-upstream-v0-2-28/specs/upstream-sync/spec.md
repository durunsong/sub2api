## ADDED Requirements

### Requirement: Integrate the pinned release and preserve the fork
The system SHALL include upstream v0.2.28 product changes while retaining documented fork behavior.

#### Scenario: Existing custom consumers
- **WHEN** Kiro, XorPay, subscriptions, token packs, balance billing, media studios, guides or custom UI are used after upgrade
- **THEN** their authorization, accounting, privacy, storage and interaction contracts remain valid.

#### Scenario: Private media requests use new gateway paths
- **WHEN** a NoContentPersistence request uses a new protocol or cache path
- **THEN** creation content is not persisted or placed in shared caches, and authorization and accounting remain enforced.

#### Scenario: Upgrade delivery
- **WHEN** the upgrade is committed and pushed
- **THEN** tests, builds, independent review and encoding checks have passed, historical migrations are unchanged, and new migrations are delivered without production execution.
