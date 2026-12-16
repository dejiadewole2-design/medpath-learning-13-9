# MedPath Learning 13.9.21 — AI Tutor & Examination Interface Upgrade

## AI Tutor
- Reworked the message composer into a compact, rounded, adaptive composer while retaining the existing MedPath blue/dark visual theme.
- Composer expands automatically as the student types and caps its height with internal scrolling for long messages.
- Sticky bottom composer keeps input controls available while the conversation scrolls.
- Reorganized voice, stop, transcript-refinement, attachment, read-aloud and send controls into a compact toolbar.
- Added an animated listening indicator for voice capture and retained the existing secure audio transcription workflow.
- Added responsive behavior for desktop and smaller windows, plus subtle message and suggestion transitions.
- Preserved existing account session, chat history, study modes, course context, attachments and AI backend requests.

## Examination Centre
- Improved the four examination mode cards with consistent responsive layout, clearer action placement and hover/focus feedback.
- Improved workspace, question card, theory panel and saved-bank presentation without changing the existing question-bank data format or offline storage.
- Kept the four native MedPath modes: Offline CBT, AI CBT, Offline Theory and AI Theory.

## Verification
- All inline JavaScript blocks pass Node syntax checks.
- This is a UI/interaction upgrade; it does not by itself repair a remote AI provider outage or an undeployed backend. Live Electron, microphone-permission and Gemini generation tests remain to be performed on the user's Windows installation.
