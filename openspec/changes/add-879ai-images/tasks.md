# Implementation Plan

Goal: nine authorized non-GPT image models work in the existing workbench with configured retail pricing.
Architecture: extend narrow API-key compatibility, reuse authorization/Images transport/settlement and workbench rendering.
Tech stack: existing Go and Vue/TypeScript; no new dependency or migration.
Spec: design.md and specs/compatible-images/spec.md.

## Tasks
- [x] Diagnose 400, verify official model names/capabilities and account/group configuration.
- [x] Confirm target repository and code scope; create isolated worktree.
- [x] Cover exact-ID forwarding/API-key fence and compatible catalog; implement and pass.
- [x] Cover MJ per-request settlement across multi-image/size/alias paths and quote units; implement and pass.
- [ ] Split hosted accounts/groups by model series and remove all user-visible supplier/cost labels.
- [x] Review diff, run focused/full applicable backend tests, build/vet, frontend checks and UTF-8/diff checks.
- [ ] Obtain explicit production release authorization after presenting tested changes.
- [ ] After release, verify all nine live models, images and actual charges within the approved test budget; then enable verified workbench options.

## Review focus
1. Unknown models and OAuth routes must stay blocked.
2. MJ images with different output sizes must not charge separately.
3. Group/channel aliases must preserve both transport identity and billing units.
4. Errors/redirects must not trigger duplicate paid requests or leak credentials/content.
5. 4K-only defaults and frontend request-price labels must match the selected model.
