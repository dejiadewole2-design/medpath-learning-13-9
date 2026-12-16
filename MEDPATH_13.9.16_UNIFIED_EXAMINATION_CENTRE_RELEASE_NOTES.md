# MedPath Learning 13.9.16 — Unified Examination Centre

## What changed
- Replaced the embedded CBT iframe workspace with a native Examination Centre inside the main MedPath application.
- Added four integrated modes: Offline CBT, AI CBT, Offline Theory and AI Theory.
- Added a central MCQ bank keyed by programme and academic level, using the existing `medpath.question-bank.v1:<programme>:<level>` storage format.
- Added a central theory bank keyed by programme and academic level, using `medpath.theory-bank.v1:<programme>:<level>`.
- Bundled the existing 1,990-question `question-bank.seed.js` into the main application and import shared 100 Level questions into the selected programme's local MCQ bank.
- AI MCQ generation uses the existing authenticated `/api/questions/generate` endpoint and saves newly generated questions into the same central MCQ bank.
- Existing AI Theory generation and the theory bank remain inside the main app.
- Added a JSON import path for transferring question-bank exports from the legacy CBT workspace. Cross-origin browser storage cannot be read automatically by the main app, so export/import is required for user-created legacy localStorage data.

## Offline/online behaviour
- Offline CBT and Offline Theory use saved local bank content and do not call the AI service.
- AI CBT and AI Theory require internet access and a signed-in account.
- Existing question data is preserved; imported duplicates are skipped.

## Important verification notes
- The legacy `cbt_phase1` source folder is retained in this package as a backup/reference and is no longer embedded in the main app's Examination Centre.
- This package has been syntax-checked, but it has not yet been exercised in a live Electron/browser session or tested against the deployed Render service.
- The 1,990 bundled MCQs were extracted from the archive's existing `question-bank.seed.js`; no claim is made that they have been externally syllabus-verified.
