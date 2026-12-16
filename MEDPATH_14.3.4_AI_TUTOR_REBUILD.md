# MedPath Learning 14.3.4 — AI Tutor Rebuild and Scope Repair

## Root cause identified
The AI Tutor send handler referenced `programmeExamAlignmentInstruction`, but that constant was declared inside a separate programme-interface initialisation function. It was therefore out of scope when a student pressed Send. The resulting `ReferenceError` occurred before the request reached `/api/tutor/chat`, so the Tutor appeared to have a connection problem even when the backend was reachable.

## Corrections
- Rebuilt the Tutor send handler as a readable, defensive asynchronous flow.
- Moved programme-specific exam-alignment selection into a helper in the same top-level script scope as the send handler.
- Removed obsolete programme-initialisation constants that were not accessible to the Tutor handler.
- Retained all seven teaching modes: explain, Socratic, quiz, clinical/programme case, summarise, plan and diagnose.
- Preserved programme, level, course, semester, topic, course outline, learner feedback, attachments, language and conversation history in the request.
- Kept server-side programme identity and curriculum context authoritative.
- Added explicit checks for online state, authenticated session, API-client initialisation, invalid JSON, empty AI responses and provider diagnostics.
- Failed requests remain visible in chat history; the student’s question is retained for retry.
- Kept microphone input/transcription, attachment support, conversation history/archive, feedback and revision profile, read-aloud and quiz-to-question-bank flow.
- Updated desktop, web and server package versions to 14.3.4.

## Data and security
No Supabase schema, student account, password, refresh token, local chat history, notes, question bank, attempt, gradebook or academic record migration was performed. Provider keys remain server-side.

## Verification boundary
This is a source-level frontend repair with regression tests and syntax checks. A live AI response still requires the matching frontend installer, a deployed healthy backend, a valid authenticated session and at least one configured eligible provider. No live Render or provider call is claimed by this source package.
