## ADDED Requirements

### Requirement: Local compatible normalization
The studio SHALL normalize recognized image files locally before references or assets are stored, using actual bytes rather than filename or MIME as format authority. Outputs SHALL be valid PNG/JPEG within 10 MiB, and existing compatible PNG/JPEG within limits SHALL retain their bytes.

#### Scenario: Phone photo
- **WHEN** a user uploads, drops or pastes a valid HEIC/HEIF photo
- **THEN** it is decoded locally and a PNG is added without a paid generation request.

#### Scenario: Other raster formats
- **WHEN** a supported WebP/GIF/BMP/AVIF/TIFF/ICO image is imported
- **THEN** the first frame/page is normalized to PNG, preserving transparency and applying image orientation.

#### Scenario: Invalid input
- **WHEN** a file is corrupt, unsupported, empty, over 32 MiB, or exceeds the decoded pixel limit
- **THEN** the studio skips that file, retains successful items in selection order and reports failure counts and the first actionable reason for a mixed batch.

#### Scenario: Video reference or library
- **WHEN** a phone photo is imported in quick or professional video creation
- **THEN** the same local normalization applies; quick references respect the current mode and 30 MiB aggregate limit, and asset errors appear in the dialog without misreporting conversion as storage failure.

#### Scenario: Touch reference controls
- **WHEN** a landscape or portrait reference is displayed on a touch screen
- **THEN** it covers the thumbnail without stretching, and preview and removal are accessible without hovering.

### Requirement: Async import isolation
The studio SHALL reject stale imports after account or draft changes and SHALL recheck the model reference limit after normalization. It SHALL prevent generation while reference imports are pending.

#### Scenario: Concurrent import
- **WHEN** paste and drop complete concurrently
- **THEN** the current reference limit is never exceeded.

#### Scenario: User changes account
- **WHEN** conversion completes after an account change
- **THEN** no converted reference or asset is saved to the new account.
