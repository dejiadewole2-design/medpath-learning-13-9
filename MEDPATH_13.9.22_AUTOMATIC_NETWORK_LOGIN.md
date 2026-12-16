# MedPath Learning 13.9.22 — Automatic Network & Persistent Sign-in

- Removed the routine manual API address and Test connection workflow from student settings.
- App automatically probes the hosted MedPath API at launch, on focus, when the window becomes visible, and when internet connectivity returns.
- Health checks repeat in the background and retry with bounded backoff after failures.
- Existing refresh tokens are persisted locally and renewed automatically; all AI Tutor, AI CBT, AI Theory and cloud API requests continue to share the same session.
- A revoked/expired refresh token is reported clearly and requires one fresh sign-in. Passwords are not stored in plaintext.
- Offline learning remains usable without network connectivity.

Security note: automatic sign-in relies on the refresh token issued by Supabase Auth and stored in this device's Electron local storage. It does not save the account password.

Validation: JavaScript syntax and archive integrity checks are performed before release. A live hosted API and full Electron runtime test are not implied.
