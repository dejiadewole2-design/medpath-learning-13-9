# MedPath Learning 13.9.9 — AI Chat Message Visibility Fix

- Fixed student/user chat bubbles so the message sent remains clearly visible while the AI is thinking and after the reply arrives.
- User messages now render in a high-contrast white bubble with dark text, independent of the app's light/dark theme.
- Improved wrapping and sizing for narrow screens.
- No authentication, backend, question-bank, or saved conversation data changes.

The existing send flow already appends and saves the student's message before the network request; the visual failure was caused by a light user bubble inheriting a light-theme/dark-theme text colour mismatch.
