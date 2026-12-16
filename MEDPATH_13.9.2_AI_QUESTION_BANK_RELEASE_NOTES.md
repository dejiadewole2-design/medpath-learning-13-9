# MedPath Learning 13.9.2 — AI Question Bank & Multi-Level CBT

## Question Bank foundation
- Bundled 1,990 unique existing offline MCQs from the five former 100-Level course-paper libraries: CHM 101 (563), PHY 101 (559), BIO (321), GST 113 (281), GST 111 (266).
- Existing course-paper links have been removed from the CBT Examination Centre. Students now use a unified Question Bank and CBT interface.
- The bundled legacy questions remain available offline without copying the full seed into browser local storage.
- Existing custom questions are migrated into a new programme- and academic-level-specific Question Bank key without deleting the old source keys.
- AI-generated CBT questions are saved to that same local bank and become available to offline CBT practice.

## Multi-level and programme separation
- CBT is available from the selected programme/level workspace, not only 100 Level.
- 100-Level bundled questions are not shown in higher-level workspaces.
- AI Tutor chat, archive and learning feedback are now separated by programme, level and selected course. Earlier mixed-course chat is preserved in a labelled archive.
- AI Tutor quiz prompts are saved as tutor-practice entries in the course Question Bank.

## Theoretical questions
- Added authenticated `/api/questions/generate-theory` endpoint for AI-generated long-answer, short-answer, essay and fictional case-based questions.
- Generated theoretical questions include model answers, marking guides and key points, and are saved in both the level theory list and central Question Bank.
- Manually added theoretical questions are also copied into the central Question Bank.

## AI Tutor presentation
- Added safe Markdown formatting and basic chemistry subscripts, superscripts and fraction rendering for live replies and saved history.
- Added responsive AI Focus Mode with Escape-to-exit; the AI's own sidebar remains independently collapsible.

## Existing services retained
- Existing Render, Supabase authentication/email confirmation, Gemini configuration, cloud sync and gradebook flows.
- Existing microphone transcription and Notes correction routes.

## Validation
- Root server, desktop main and preload JavaScript syntax checks pass.
- All inline scripts in `index.html` and `phase12.html` pass Node syntax parsing.
- Bundled seed contains 1,990 unique valid four-option MCQs.
- Existing gradebook tests pass 7/7.

## Deployment note
- Deploy the updated `server/index.js` to the existing Render service before using AI-generated CBT or theory questions.
- The desktop package includes `question-bank.seed.js`. The static web deployment folder `cbt_phase1/web` must also include the updated `index.html`, `phase12.html` and `question-bank.seed.js`.
- AI generation requires an online connection and signed-in account; saved Question Bank questions remain usable offline.
