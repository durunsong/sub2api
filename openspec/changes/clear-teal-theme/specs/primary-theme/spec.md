## ADDED Requirements

### Requirement: 清透青主题

The frontend SHALL use the selected clear teal palette for shared brand accents without recoloring platform identities.

#### Scenario: Light and dark navigation
- **WHEN** a console route is active
- **THEN** its light navigation accent uses `#096c6e` on `#e9fcf9` and its dark text uses `#37dcce`

#### Scenario: Primary action
- **WHEN** a user views a primary action on the home, authentication or console page
- **THEN** white text has at least 4.5:1 contrast at both gradient endpoints and on hover

#### Scenario: Platform fallback
- **WHEN** a platform has no mapped accent
- **THEN** it uses `#12b4ad` while known platforms retain their own colors
