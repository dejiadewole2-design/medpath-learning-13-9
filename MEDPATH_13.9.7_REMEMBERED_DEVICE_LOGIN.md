# MedPath Learning 13.9.7 — Remembered Device Login

## Changes
- Previously authenticated users on the same Windows user profile/device are returned to their last selected programme and academic level without seeing the welcome/login gate again.
- The remembered session is refreshed quietly in the background when internet is available.
- A temporary network outage does not clear the locally stored refresh token or block access to locally saved study materials and offline CBT.
- Main workspace refresh handling no longer deletes the remembered local session merely because the refresh service returns an authentication error; protected online requests still require a valid access token.
- Explicit Sign Out remains the action that clears the locally remembered session.
- No password is stored. Session tokens remain in the app's local storage on that Windows user profile.

## Security and limitations
- This is remembered-device sign-in, not passwordless creation of a new cloud session. A valid refresh token is required for online account access.
- If the user explicitly signs out, clears app data, changes Windows user profile/device, or the identity provider revokes/expires the refresh token, online access may require sign-in again.
- If the internet or hosted backend is unavailable, students can continue with local materials and offline CBT; new AI generation and cloud sync require connectivity.
- Do not share a Windows account with other people. Anyone with access to the same Windows profile can access the locally remembered MedPath session.
