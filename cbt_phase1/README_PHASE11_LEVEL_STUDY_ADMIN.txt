CBT PRACTICE HUB — PHASE 11

Includes a separate Learning Centre module with academic level selection (100, 200, 300, 500 and 600 Level), a 100-Level starter course list, Free Study Mode for saved custom-bank questions, an AI tutor interface wired to POST /api/tutor/chat, and a separate administrator configuration screen.

IMPORTANT LIMITATIONS
- 200/300/500/600 Level course catalogues are placeholders until approved course outlines are added.
- Free Study Mode currently displays saved custom Question Bank questions. Built-in paper HTML content is still accessed through the existing course-paper pages; it is not automatically converted into topic question records.
- AI Tutor requires a backend endpoint POST /api/tutor/chat. The currently deployed Phase 10 backend does not yet provide this endpoint, so AI chat will report that it is unavailable until backend work is completed.
- Administrator PIN is a local interface barrier only, not real security. Enforce administrator roles on the backend before public deployment.
- AI provider secret keys must be stored only as backend environment variables, never in this app. Supabase publishable keys are public client configuration, not secret keys.
- Existing Network & AI code remains in the source for compatibility; technical configuration navigation has been replaced by the Learning Centre and Administrator entry points.
