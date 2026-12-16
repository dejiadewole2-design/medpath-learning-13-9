# MedPath Learning 13.9.1 — Voice & CBT Reliability Update

## Included changes
- Replaced the fragile speech-recognition-only microphone path with push-to-talk audio recording using `MediaRecorder` and the existing authenticated Gemini backend.
- Added authenticated `/api/tutor/transcribe-audio` transcription. Audio is processed in the request and is not written to application storage. Transcript text is inserted into the Tutor or Notes editor for review before use.
- Kept browser speech recognition as a fallback when MediaRecorder is unavailable.
- Added explicit Electron microphone permission checks and request handling.
- Updated web Permissions-Policy to allow microphone access from the app's own origin while continuing to deny camera and geolocation.
- Added a persistent, collapsible AI Tutor study sidebar.
- Fixed AI-generated CBT questions being saved to the wrong local-storage key. Generated questions now save to the active programme's custom Question Bank, which feeds the existing custom CBT examination builder.
- Improved auth refresh behaviour: simultaneous refresh requests share one request, and temporary account-service failures no longer erase a student's saved session. Only definitive invalid-token responses clear it.
- Added a foreground-only health check every four minutes while a signed-in app is open to reduce Render Free cold starts. This cannot prevent platform restarts or guarantee always-on availability.

## Existing services retained
- Existing Render backend and Supabase project.
- Existing Gemini provider key and configured AI model.
- Existing sign-in, email confirmation, chat, gradebook and cloud-sync flows.
- No new paid service or backend has been introduced.

## Verification performed
- `node --check server/index.js` — passed.
- `node --check desktop/main.cjs` — passed.
- All inline JavaScript blocks in `phase12.html` and `index.html` — passed syntax checks.
- `node --test server/gradebook-core.test.js` — 7/7 tests passed.

## Important deployment note
The new audio route is part of the existing server. Deploy the updated `server/index.js` to the existing Render service before testing microphone transcription. The desktop app must be rebuilt/replaced with this 13.9.1 source. No secrets belong in the ZIP or Git repository.
