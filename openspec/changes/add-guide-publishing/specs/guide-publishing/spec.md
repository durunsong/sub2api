## ADDED Requirements

### Requirement: Draft publication and access
The system SHALL permit administrators to edit and explicitly publish guides and authenticated readers to retrieve only published snapshots.

#### Scenario: Revise a live guide
- **WHEN** an administrator saves changes to the title, category, order or body of a live article
- **THEN** readers continue to see its previous snapshot until a successful publish

#### Scenario: Concurrent changes
- **WHEN** an administrator updates, publishes, withdraws or deletes a guide using an obsolete revision
- **THEN** the server rejects the operation and preserves the current state

#### Scenario: Withdrawal
- **WHEN** an administrator withdraws a guide
- **THEN** its detail and index entry become unavailable to readers while its draft remains editable

### Requirement: Guide navigation
The application SHALL offer categorized article navigation, title search and shareable section links in a login-protected tutorial reader.

#### Scenario: Share a guide section
- **WHEN** a signed-in reader opens a published guide URL with a heading fragment
- **THEN** the reader sees that article and can navigate directly to the matching section

#### Scenario: Empty library on upgrade
- **WHEN** no guides are published and an existing tutorial menu is configured
- **THEN** the reader offers a route to the previous tutorial

### Requirement: Search article text and navigate long guides
Authenticated readers SHALL be able to find published guides by title or body and return to the top of a long article.

#### Scenario: Select a search result
- **WHEN** a reader types a term found in a published article
- **THEN** suggestions show the article title and a highlighted excerpt, and selecting a suggestion opens that article

#### Scenario: Read a long article
- **WHEN** a reader scrolls down the page
- **THEN** the active section is indicated in the outline and a back-to-top control returns focus to the top

### Requirement: Screenshot instructions
Administrators SHALL be able to insert multiple screenshot URLs and formatted instructions in a shared preview and reader layout.

#### Scenario: Desktop and narrow reading
- **WHEN** a guide contains a two-column 步骤 / 说明 or Steps / Description table with a screenshot in the first column
- **THEN** roomy content displays wider screenshots on the left and instructions on the right, and narrow content stacks each row without horizontal page overflow
- **AND** ordinary tables and sanitizer protections remain intact

#### Scenario: Enlarge an image
- **WHEN** a reader clicks or presses Enter/Space on an unlinked image
- **THEN** a focus-contained preview opens, Escape closes it and focus returns to the image
- **AND** linked images retain their link behavior

### Requirement: Copy code examples
Readers and administrators previewing a guide SHALL be able to copy each nonempty code block independently.

#### Scenario: Copy code
- **WHEN** a user activates a code block copy button with a pointer or keyboard
- **THEN** the exact code text, including indentation and line breaks, is copied without UI labels or search markup
- **AND** the button reports success only after a successful copy, or reports failure and permits retry
- **AND** navigating away cleans up that block's controls and feedback timers
