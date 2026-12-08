MEDPATH LEARNING 12.20.0 — AI STUDY COACH

This update extends Free Study's topic-aware AI companion with configurable explanation depth, teaching approach, response language, Socratic learning, understanding checks, applied scenarios, follow-up conversation, and optional read-aloud.

The backend now includes POST /api/tutor/chat. Deploy the updated server folder and configure AI_API_KEY on the server. AI_BASE_URL and AI_MODEL are optional. Do not put provider keys in the desktop app.

The desktop client calls the configured backend URL. If the endpoint or provider is not configured, the app clearly reports that AI is unavailable and preserves student notes.

AI output is a learning aid, not official IUO curriculum, official exam questions, a source citation, or patient-specific medical advice. Students should verify important facts with approved materials.

Verification performed: ZIP integrity; Node syntax check for server; inline JavaScript syntax check; mirrored app-file consistency. Not performed: live provider request, deployed backend test, or Windows Electron runtime test (requires the user's configured service and Windows environment).
