MEDPATH LEARNING 12.22.0 — SMART STUDY MODE UPDATE

Integrated into the existing Free Study workspace (not a separate study product):
- Local topic mastery/confidence tracking (1–5) and suggested spaced revision intervals.
- Weak-topic identification from low confidence ratings.
- Due revision queue with navigation back to the selected topic.
- Topic-linked active-recall flashcards with reveal and review-again / knew-it scheduling.
- Personal daily study target and target date saved locally.
- Learning analytics for topics rated, weak topics, reviews due and flashcard count.
- AI topic-practice question shortcut using the existing secure /api/tutor/chat endpoint.
- One-click export of smart-study learning records.
- Automatic local recovery snapshot every 60 seconds for study progress, notes, library and smart-study data.
- Offline study materials and saved records remain local; live AI still requires a configured backend.

Limitations: confidence-based mastery is a self-rating, not a measured exam score. AI-generated questions require the configured backend and are not official IUO questions. Recovery snapshots are local to this device and browser profile. No live AI/backend or Windows installer test has been performed.

Build on Windows with npm install, then npm run build:win.
