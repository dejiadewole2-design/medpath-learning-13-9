# MedPath Learning 13.9.18 — Single-App Examination Repair

- The desktop entry remains the MedPath launcher and main `phase12.html` workspace.
- Removed the legacy standalone CBT application directories from this distribution.
- Replaced old CBT `index.html` entry points with redirects to the MedPath launcher.
- Removed legacy hidden CBT button compatibility; AI MCQ navigation now opens the native MedPath AI CBT panel.
- Offline CBT, AI CBT, Offline Theory, AI Theory and the central programme/level question banks remain in the main MedPath Examination Centre.
- AI Tutor no longer blocks on an obsolete legacy network-config key; it uses the same MedPath account session and API transport as the other AI tools.
- The native MCQ seed bank is retained.

Live Electron, sign-in and remote AI service tests are still required after building; this release does not claim those external services have been live-verified.
