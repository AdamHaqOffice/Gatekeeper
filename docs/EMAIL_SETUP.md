# Weekly Engineering email — no paid provider

Use a private standalone Google Apps Script with MailApp, independent of Netlify. The proposed schedule is Monday morning (8–9 AM, Toronto time). It reads saved reminder events and verifies linked fields against the current saved DOCX/XLSX revision via the read-only GateKeeper digest endpoint. Completed document fields disappear automatically, and missing fields reappear if cleared. Only standalone manual tasks use manual completion. Snoozed reminders are excluded. New automatic findings are not emailed unless assigned as saved reminders. No notes or document values are emailed. No email is sent to a recipient with zero remaining items. If the scan service fails, delivery stops rather than sending stale reminders. No authenticated employee identity is inferred from assignee labels.

## Setup after live Drive testing

1. Connect the sandbox and configure GK_REMINDERS_FOLDER_ID in Netlify. Verify saved reminders persist. Set GK_DIGEST_KEY in Netlify to a separate random secret of at least 32 characters, different from GK_ACCESS_KEY.
2. Create a private standalone project at https://script.google.com/ using the account authorized to read the sandbox and send reminders. Paste email/WeeklyDigest.gs into Code.gs. Enable showing appsscript.json in project settings and copy email/appsscript.json there.
3. Under Script Properties set:
   - GK_SANDBOX_ROOT_ID: authorized sandbox root.
   - GK_REMINDERS_FOLDER_ID: dedicated folder directly under that root.
   - GK_SITE_URL: deployed HTTPS site origin.
   - GK_DIGEST_KEY: the same separate private digest key configured in Netlify. Never use the workspace access key.
   - GK_TIME_ZONE: America/Toronto (or agreed timezone).
   - GK_ENGINEERS_JSON: approved recipient/alias mapping. Fictional example: [{"email":"engineer@example.com","owners":["Engineer name"]},{"email":"lead@example.com","owners":["Team lead"],"includeUnassigned":true}]. Only a deliberately authorized lead with includeAll=true sees all items including conflicting edits.
   - GK_EMAIL_ENABLED: false
4. Run previewWeeklyDigest and approve the requested scopes. Run previewFirstEmail to review the message privately. No mail is sent.
5. Test with ONLY your own approved test email, set GK_EMAIL_ENABLED=true and run sendWeeklyDigest. Verify receipt and that running again does not send a duplicate.
6. After approval, set the real Engineering allowlist privately and run installWeeklyDigest. The trigger runs under the installing account. Google chooses a time within the hour. To stop, set GK_EMAIL_ENABLED=false and run removeWeeklyDigest.

Remaining quota is checked before sending. A weekly per-address reservation prevents duplicate sends; investigate uncertain sends before removing a reservation. At most 500 event files are read. Invalid or duplicate events fail closed. Google account policies and quotas apply. This code does not create a live trigger or send email merely by deploying the website.

References: https://developers.google.com/apps-script/guides/services/quotas and https://developers.google.com/apps-script/guides/triggers/installable
