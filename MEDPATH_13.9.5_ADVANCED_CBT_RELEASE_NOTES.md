# MedPath Learning 13.9.5 — Advanced Integrated CBT & Offline AI Readiness

## Fixed
- Moved the CBT workspace section out of the Examination Centre section. It is now a sibling workspace page, so the main page router can actually display it instead of hiding it inside its parent.
- Added an always-visible Back to Examination Centre action in the integrated CBT header and a safe postMessage return bridge.
- CBT iframe now receives the selected programme and level through URL parameters; the CBT module applies these values rather than relying on stale localStorage defaults.
- Replaced the literal `${programmeName}` text in the Examination Centre card with a live programme label.
- Theory generation now detects HTML/stale-backend responses and reports a clear deployment instruction instead of exposing a JSON parser error.

## Offline CBT
- The saved Question Bank remains local-first and can be used without an internet connection.
- Offline practice selects from seeded and student-saved questions, randomises the question and answer order, and records results locally.
- AI generation is explicitly blocked while offline; the UI directs students to saved Question Bank practice instead of pretending to generate questions.

## Advanced examination controls
- Added a question navigator with current, answered and flagged states.
- Added mark-for-review toggle and counts for answered, unanswered and flagged questions.
- Added direct navigation between questions and a submit-examination action in timed mode.
- Existing timer, automatic submission, calculator gating, explanations, answer review and local attempt history are retained.

## Backend / AI
- The server already contains authenticated `/api/questions/generate` and `/api/questions/generate-theory` endpoints. The live Render health response previously showed 13.9.0, which predates the theory-generation route used by this frontend.
- Deploy this package's `server/` directory to the existing Render service. The health endpoint will report 13.9.5 after deployment.
- Keep existing Render environment variables and Supabase configuration. Do not add provider keys to the desktop app or expose them in screenshots.

## Verification
- Inline JavaScript syntax checks passed: phase12.html (5 script blocks), index.html (13 script blocks).
- `node --check server/index.js` passed.
- `node --test server/gradebook-core.test.js`: 7/7 passed.
- ZIP integrity checked after packaging.
