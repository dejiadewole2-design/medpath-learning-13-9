# MedPath Learning 13.9.27 — Automatic sign-in recovery stabilization

## Review findings in the 13.9.26 update

1. The desktop client and the `web/` client did not share the same network/authentication implementation. The web copy still exposed the manual API save/test workflow and contained older startup logic.
2. `refreshSession()` returned `null` whenever the refresh-token field was absent or incomplete, even when the access token was still valid. This made AI and cloud requests report that login was required prematurely.
3. The background health check could report success while session restoration had failed, so the automatic retry loop could stop instead of continuing to reconnect.
4. The UI could label an email-only remembered profile as signed in even when there was no usable access token.
5. The hosted API shown in the user's app was still reporting 13.9.15. The 13.9.26 client-side changes therefore were not matched by a confirmed deployment of the updated backend.

## Changes in 13.9.27

- Keep a still-valid access token usable while renewal is retried; do not force an immediate sign-out just because renewal data is damaged or the account service is temporarily unavailable.
- Refresh only when required (near expiry or after an API 401), with one in-flight refresh per renderer and cross-window coordination.
- Fall back to a local-storage lease if Web Locks cannot be acquired before the task starts.
- Derive the expiry timestamp from `expires_in` or the JWT expiry claim when necessary; normalize millisecond timestamps.
- Retry background session restoration when the backend is healthy but the account session is not ready.
- Reject incomplete login responses instead of displaying a success message and saving a broken session.
- Distinguish a remembered profile from a live authenticated session in account/service status.
- Align desktop and web network/authentication code and remove the old manual connection/test controls from the web settings panel.
- Bump the backend health version to 13.9.27 so the deployed server can be positively identified.
- Preserve local study records; no local storage clearing, account deletion, or password storage is introduced.

## Validation performed

- Server unit tests: 13/13 passed.
- Inline browser JavaScript: 14 scripts syntax-checked successfully.
- Server and Electron JavaScript syntax checks passed.
- A live Supabase login/refresh cycle, Render deployment, and packaged Electron runtime test have not been performed in this environment. Do not treat the repair as live-verified until the hosted `/api/health` endpoint reports 13.9.27 and a real app session survives an access-token renewal.

## Deployment requirement

The desktop package contains the client code. Render hosts the separate `server/` API. Both must be updated. Keep the existing Render environment variables and Supabase project settings unchanged. After deploying the updated `server/` folder, `/api/health` must report version `13.9.27`. Do not paste `.env` contents or service-role keys into chat.
