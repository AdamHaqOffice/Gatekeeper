# Changelog

## 0.1.1 – Workspace and document completion
- New dashboard, searchable/filterable project workspace, outstanding information page and CSV export.
- Modal project creation and template selection, editor search and filters, live counts, session drafts, field-change preview, safer save flow.
- Multi-project fictional demo with Word and Excel templates and local persistence.
- Revision lineage, branch-conflict warning, source provenance for reused values, stale scan detection and mapping validation.
- Server checks mapping/pathway and download source version; discovery batches requests.

## 0.1.0 – Document engine
- Initial Google Drive sandbox adapter, DOCX/XLSX field mapping and deterministic validation.
- Safe new-document and revision generation. No AI dependencies.

## 0.1.2 – Collect once, reuse explicitly
- Project-wide questionnaire scans existing current documents and selected missing templates, groups explicitly mapped compatible fields and suggests sourced answers.
- Per-document draft queue with conflict checks, partial completion and independent save/review.
- Mapping rule inspection and proposed private manifest export; no automatic activation.
- Browser regression checks include multi-document questionnaire and mapping rules. Fixed revision history assertion to account for adjacent date metadata.

## 0.1.3 – Notifications and reminders
- Header bell and notification centre with current scan findings, due dates, overdue and upcoming follow-ups, owner filtering, snooze and completion.
- Project reminders and linked field reminders follow revision history and resolve on a verified scan.
- Demo persistence and optional append-only private Drive reminder event storage.
- Corrected navigation accessibility labels and browser selectors.

## 0.1.4 — Engineering weekly email
- Private Google Apps Script digest, approved recipient aliases, preview-only mode, quota check, duplicate guard, weekly trigger and stop control.
- Added setup guide and explicit confirmation of resolved linked reminders for email. No production deployment or email trigger installed.

## 0.1.5 — Document-driven email resolution
- Weekly digest checks current Word/Excel revisions using shared validation rules. No manual linked-reminder completion, no stale completion assumptions; reopened fields return automatically. Skip zero-item digests. Dedicated read-only key, fail closed on service failures.

## 0.1.6 — TabTell
- Rename the application, email sender, demo content, exported filenames, package and documentation to TabTell.
- Migrate legacy demo browser storage on save and accept existing reminder event markers. Existing GK_ environment variables, Drive IDs and document revision references remain compatible.

### Dashboard and brand refinement
- Removed the promotional dashboard hero and sidebar slogan; retained project creation and batch scan in a compact action row.
- Applied the supplied Abatement web palette: navy #002C5C, red #CF0A2C, dark grey #404041, light grey #EEEFF0.

### Questionnaire and connection refinements
- Single confirmation saves prevalidated questionnaire outputs and rescans them; partial failures remain retryable, original files preserved.
- Direct project folder links and explicit demo-only notices throughout the workspace.
- Optional tab-session connection restoration; failed restoration does not silently enable demo work.
- Safe OAuth error diagnostics with allowlisted Google error codes and no raw token response.
