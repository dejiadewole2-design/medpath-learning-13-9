# MedPath Learning 13.9.17 — Interaction and AI Repair

- Fixed a fatal navigation refresh error: the unified Examination Centre had removed a legacy hidden CBT button still dereferenced by the shared exam renderer. The hidden compatibility element is now retained and routes to the integrated AI CBT.
- Made the legacy CBT button update null-safe.
- Added the known MedPath Render API URL as a default for launch sign-in and the in-app authenticated API client, while preserving any URL explicitly saved by the user.
- Preserved the central MCQ/theory banks and the integrated examination modes from 13.9.16.

Live authentication, AI generation and Electron runtime still require testing on the user's machine and a healthy deployed backend.
