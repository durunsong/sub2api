## ADDED Requirements

### Requirement: Independent group display multiplier
The system SHALL display only positive configured group display multipliers without using them to calculate prices or usage.

#### Scenario: Hidden by default
- **WHEN** a group has a zero or missing display multiplier
- **THEN** its label is hidden even when the real or custom rate is positive

#### Scenario: Independent updates
- **WHEN** an administrator configures 1.25, updates unrelated fields, then explicitly sets 0
- **THEN** the group retains 1.25 until cleared and its billing rate stays unchanged

#### Scenario: Mixed export
- **WHEN** exported usage contains groups with and without display multipliers
- **THEN** only configured rows have values and an entirely hidden export has no multiplier column
