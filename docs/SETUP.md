# Configure TabTell safely

The public site is demo-only until all private server variables are configured. Do not include private material in the repository or Vite environment variables.

1. In Google Cloud, create a project and enable Google Drive API. Configure the OAuth consent screen for your authorized test account. Create a Desktop OAuth client. A full Drive scope is needed to discover existing files; the backend applies an additional sandbox ancestry boundary. Use a dedicated test Google account where possible.
2. Run npm install and npm run connect locally. Follow the printed Google authorization URL. Store the refresh token securely. Desktop OAuth apps in testing may issue short-lived refresh tokens; consult the Google console. Do not share the refresh token.
3. In Netlify site settings, add server-side GK_GOOGLE_CLIENT_ID, GK_GOOGLE_CLIENT_SECRET, GK_GOOGLE_REFRESH_TOKEN, GK_ACCESS_KEY (at least 24 random characters), GK_SANDBOX_ROOT_ID, and GK_CONFIG_FILE_ID (the ID of a private JSON mapping file uploaded into that sandbox). For small demo mappings only, GK_CONFIG_JSON can be used instead of GK_CONFIG_FILE_ID. Set them for Functions/runtime; redeploy. Do not prefix any of these with VITE_.
4. Upload the supplied private mapping manifest into the sandbox root, then copy the file ID from its Drive URL into GK_CONFIG_FILE_ID. Keep the mapping file private and outside GitHub. The configured root ID must match its rootId exactly. Private mapping example (synthetic values only):
   {"rootId":"YOUR_SANDBOX_ROOT","projectParents":[{"id":"YOUR_PATHWAY_FOLDER","name":"Full","exclude":["Completed","On Hold"]}],"templates":[{"id":"YOUR_MASTER_FILE","name":"Proposal","format":"docx","match":["proposal"],"fields":[{"key":"description","label":"Description","required":true,"locator":{"table":0,"row":1,"col":0,"anchor":{"col":0,"offset":-1,"text":"Description"}}}]}]}
5. On deployed site, Settings -> enter access key -> Connect. Check that the selected root is the test sandbox. Inspect template layout to download a private layout report for configuration.
6. Create a fictional project and generate a test document. Verify the master remains untouched. Scan and create a revision, inspect formatting in Office. Only after validation consider expanded deployment.

This V1 uses a single shared test access key, not enterprise identity. Anyone who possesses the key can access the configured sandbox through TabTell. Rotate it on suspected compromise, restrict who receives it, never expose it in screenshots or logs, and do not configure the production root. Do not enable real company data access on an unapproved public deployment. All Drive API calls are performed by the server; the access key stays in memory by default if the remember option is unchecked; the optional checked Remember connection in this tab control stores it in sessionStorage for reloads. Disconnect clears it. Do not use remembered access on shared or untrusted machines. Failed reconnection requires an explicit demo choice.

Limits: original DOCX/XLSX up to 4 MiB, 3000 discovered files, manual refresh/scan. Files with unsupported controls or ambiguous anchors require manual editing. Separate output files prevent destructive overwrites, but are not an automatic replacement of the original. No background tasks or paid runtime AI.

## Preview before Netlify
Run `npm install`, then `npm run dev` locally to try the fictional demo. Live Drive calls require the server function (Netlify or a properly configured local Netlify development environment). The demo includes multiple projects, Word and Excel templates, scanning, revision history and browser-only persistence. Reset it from Settings. Do not enter actual company data into the demo.

## Shared reminder storage (optional)
Create a private empty folder named TabTell Reminders directly inside the authorized sandbox root, not inside a project pathway. Set GK_REMINDERS_FOLDER_ID to its Drive folder ID. The app writes append-only JSON event files in that folder; no project documents or master templates are overwritten. Updates check the last seen revision and concurrent branches are flagged for administrator review. Limit: 500 event files until archival support is added. Do not share this folder publicly. Without the variable, live reminders are session-only. Employee names are assignment labels; individual employee login and outbound notifications are not implemented.

## Weekly email
After live reminder persistence is tested, follow [EMAIL_SETUP.md](EMAIL_SETUP.md) for private setup, preview, a self-addressed test and optional weekly Engineering delivery.

Set a separate private GK_DIGEST_KEY (32+ characters, different from GK_ACCESS_KEY) in Netlify and Apps Script for automatic linked-document verification. See EMAIL_SETUP.md.

## Questionnaire submission and OAuth diagnostics
Answer mapped missing fields, then Submit answers and Confirm & save once. Files are independently saved as new Office files or revisions; this is not an atomic multi-file transaction. Failed or unconfirmed files can be retried in the open confirmation dialog using the original request IDs. If the dialog is closed after a failure, refresh and inspect the project before starting a new questionnaire. Source versions and original files are protected. OAuth errors display allowlisted provider error codes only; raw responses, tokens and secrets are never displayed. Compare the deployed client ID, secret and full refresh token against a successful OAuth Playground refresh and redeploy.
