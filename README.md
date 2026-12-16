# GateKeeper V1

Build products, not paperwork.

A deterministic, zero-AI document automation workspace. The first release prioritizes finding projects, generating original-format Office documents, scanning mapped fields, and completing outstanding information.

## Run
- Node.js 22: npm install, npm run dev.
- npm test and npm run build.
- Netlify uses the supplied configuration; public builds start with fictional demo data.

## Live sandbox
See docs/SETUP.md. Configure credentials and the private mapping manifest server-side, then use Settings to connect with your workspace access key. Never commit company documents, real IDs, private configuration, credentials, or customer data.

## Current implementation
- Project discovery and creation under configured folders.
- Template-specific DOCX/XLSX reading and generation, deterministic field validation, explicit reuse suggestions.
- Missing-field editor, project scan, template coverage (missing or unmatched files), download and separate Drive revision files.
- No AI dependencies, no paid processing service.
- No master overwrites, no production connection, no automatic approval or email.
- Existing files are revised by creating a separate copy; in-place updates, background scanning, workflow checklist approval and full multiuser access are not implemented.
- Mappings are provisional until verified against company templates; unsupported structures fail closed. Native Google Docs/Sheets, PDF and ZIP contents are not editable.

See docs/SETUP.md and docs/V1.md.

## V1 workspace update (0.1.1)
- Dashboard, project and document filters, workspace-wide outstanding-information queue with CSV export.
- A proper project creation dialog, template selector, field search, live validation counts, session drafts and a review-before-save dialog.
- Revision history groups related copies; competing branches are flagged rather than counted as current documents.
- Explicit suggestions from other scanned current documents, with conflicting values flagged.
- Demo contains multiple fictional projects, real DOCX/XLSX generation and browser-local demo persistence. Live files, credentials and drafts are never written to demo storage.
- Manual scans remain intentional; no automatic approvals, mandatory-template inference, or production access.

## V1.2 project questionnaire
Collect missing answers across scanned current project documents and explicitly selected uncreated templates. Shared fields are grouped only through configured share keys and compatible field types. Answers are prepared as separate session drafts; review each document before saving. Conflicting/stale draft answers are rejected. Template Mapping Rules displays locators, required flags and placeholders and exports a proposed private configuration for administrator review. It never updates the active manifest. No AI or production access.

## V1.3 — In-app notifications and reminders
The notification centre combines current document findings with manual project reminders. Assign by name/department, choose a due date, snooze, complete or reopen. Linked reminders resolve only when the current document field scans present; completing a reminder manually does not complete a document. Demo reminders persist locally. Live shared persistence requires a dedicated private Drive folder (GK_REMINDERS_FOLDER_ID); otherwise live reminders remain in memory for the session. No email, push delivery, background scans or authenticated employee assignment yet.

## V1.4 — Weekly Engineering email
Optional free weekly digest through a private Google Apps Script and MailApp quota. See [email setup](docs/EMAIL_SETUP.md). Delivery disabled until authorized. The V1.5 update verifies linked document fields automatically before delivery. No paid email provider or AI runtime.

## V1.5 — Automatic reminder resolution for email
The weekly digest uses the same Office validator as the app to inspect the current revision of each linked document before delivery. It omits resolved fields automatically, reopens missing fields, flags ambiguous or unsupported mappings and stops on service errors. Separate read-only digest credential; no document field values returned. No manual confirmation for linked reminders. No email when no work remains. See updated [email setup](docs/EMAIL_SETUP.md).
