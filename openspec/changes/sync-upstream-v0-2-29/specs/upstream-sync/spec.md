## ADDED Requirements

### Requirement: Integrate release v0.2.29 without losing fork features
The gateway SHALL support GPT-6.3 Astra, per-window automatic resets, forwarded-model cooldowns and opt-in relay tier billing while preserving fork customizations.

#### Scenario: Existing fork installation
- **WHEN** the operator upgrades from the customized v0.2.28 release
- **THEN** existing SQL and fork-only functionality remain intact and both quota windows default to selected for legacy accounts

#### Scenario: Model and account settings
- **WHEN** an administrator uses the new OpenAI settings
- **THEN** official endpoints retain standard billing and unrelated platform settings remain available
