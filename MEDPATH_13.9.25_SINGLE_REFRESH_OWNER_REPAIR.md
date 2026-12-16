# MedPath Learning 13.9.25 — Single-owner session renewal repair

## Root cause found in the supplied 13.9.24 archive
The Electron app loads the root `launch.html`. Its remembered-session startup routine independently POSTed the stored Supabase refresh token to `/api/auth/refresh`. After the workspace opened, `phase12.html` also renewed the same token through its own `refreshSession()` flow. Supabase refresh tokens rotate, so two requests using the same token can race: one can succeed and rotate the token while the other receives 401. The phase12 client then marks the session as needing sign-in. This matches the reported pattern of automatic login appearing to work briefly before changing to a session warning.

## Changes
- Removed the independent refresh request from `launch.html`. It now restores the local profile and opens the workspace without touching the refresh token.
- Kept `phase12.html` as the single owner of refresh-token renewal.
- Made successful password sign-in validate that both access and refresh tokens were returned, save the complete session, clear the stale `medpath.auth-needs-login.v1` marker, and enable remembered-device state.
- No study data, question banks, profile data, or existing local storage keys are cleared.

## Validation
This is a source-level repair based on the supplied archive. It still requires testing in the user's installed Electron app and deployment verification for any backend changes. Do not delete app data or manually clear local storage.
