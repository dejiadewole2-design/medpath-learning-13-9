# MedPath Learning 12.19.0 — Free Study AI Companion

Adds an optional AI study companion to every selected Free Study topic. Students can request step-by-step or simpler explanations, worked examples, revision summaries, flashcards, practice questions, common misconceptions, and study plans. The request includes programme, academic level, course, unit, topic, subtopic and relevant student-provided material.

The companion uses the existing secure `/api/tutor/chat` backend endpoint. An administrator must configure the backend URL and provider credentials server-side. No API secret is stored in the desktop app. If the backend is missing or unavailable, Free Study remains usable and no saved material is overwritten. Students explicitly choose whether to insert or save generated content. AI-generated questions are not presented as official IUO questions.

Validation: ZIP integrity and JavaScript syntax checks. Windows Electron runtime and live backend testing have not been performed.
