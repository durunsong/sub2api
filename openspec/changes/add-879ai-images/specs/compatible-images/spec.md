## ADDED Requirements

### Requirement: Explicit compatible image models
The gateway SHALL forward the nine configured non-GPT image model IDs unchanged through authorized OpenAI API-key Images accounts and SHALL reject unknown image IDs and OAuth routes for these models.

#### Scenario: Workbench generation
- **WHEN** an authorized user selects a configured Nano Banana, Seedream or Midjourney model
- **THEN** the catalog supplies supported dimensions, omits GPT quality/mask controls, and the request reaches the Images endpoint without model renaming

### Requirement: Request pricing for Midjourney
Explicit per-request Midjourney pricing SHALL charge one unit for one successful generation regardless of candidate count, while retaining the actual image count and preserving all per-image model billing.

#### Scenario: Four candidates
- **WHEN** a successful Midjourney request returns four candidates and its configured unit price is 0.25 with rate 3
- **THEN** total user cost is 0.75 and the workbench labels the price per request

### Requirement: Private supplier configuration
The user-visible catalog and groups SHALL show only model series and retail prices, without supplier account names, upstream identity or cost multipliers.

#### Scenario: Unverified provider
- **WHEN** a new provider has not passed actual workbench generation and settlement checks
- **THEN** its prepared model overrides remain hidden until verified
