# MedPath Learning 13.9.29 — Authentication Session Repair

This update targets the 13.9.28 login failure where the desktop client received an apparent successful response without a usable refresh token.

Changes:
- Normalizes Supabase GoTrue authentication responses whether token fields arrive at the top level or inside `session`.
- Rejects incomplete login/refresh responses at the API instead of returning a misleading success.
- Adds no-store handling for credential/session responses.
- Updates the desktop/web client to accept either standard token shape while still requiring both access and refresh tokens before saving a signed-in session.
- Does not clear local storage, reset accounts, or alter learning records.

Deployment requirement: the server changes must be deployed to Render (the repository's `render.yaml` uses `rootDir: server`). Updating the desktop files alone cannot change the hosted authentication endpoint.

Validation performed locally: syntax checks and unit tests. No live Supabase login was performed; it requires the user's private credentials and live hosted service.
