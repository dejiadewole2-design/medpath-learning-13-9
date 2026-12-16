# MedPath Learning 13.9.8 — AI readability, Free Study generation and attachments

## Included
- Increased AI tutor response and composer typography with responsive sizing for desktop and smaller windows.
- Increased Free Study AI output typography and render its Markdown through the same safe renderer used by the AI Tutor.
- Added a prominent **Generate full study topic** action for the currently selected Free Study topic. It asks for objectives, prerequisites/key terms, a detailed level-appropriate lesson, worked examples, misconceptions, revision summary and an 8-question self-test with answers.
- Kept Free Study notes/material, personal notes, key points, review and autosave features intact.
- Added attachment pickers to both Free Study AI and the main AI Tutor.
- Supported image files (PNG, JPG, WEBP, GIF), PDF, TXT, Markdown, CSV and JSON. Text formats are read in the client; images and PDFs are sent as temporary inline data to the configured AI provider. PDF visual/text understanding is enabled for the Gemini provider; other OpenAI-compatible providers receive images and text files, but not PDFs.
- Attachments are limited to four files, 5 MB per file and 8 MB combined. They are not written to MedPath storage by this feature; they are sent with the AI request and cleared after a successful response.
- Expanded the authenticated tutor endpoint to validate and process the attachment payload. Gemini receives image/PDF inline data; OpenAI-compatible APIs receive image_url parts.
- Health endpoint and package version updated to 13.9.8.

## Verification performed
- `node --check server/index.js` passed.
- All 5 inline script blocks in `phase12.html` passed `node --check`.
- `node --test server/gradebook-core.test.js`: 7/7 passed.

## Deployment note
Online AI attachment analysis requires deploying this version of `server/index.js` to the hosted backend. Existing hosted 13.9.0 service will not understand the new attachment schema. The frontend alone cannot activate these backend changes. AI generation still requires an internet connection and a configured AI provider key on the server. Offline saved notes and study materials remain available.
