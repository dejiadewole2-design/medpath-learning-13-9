# MedPath Learning 14.2.1 — Programme Workspace and AI Recovery Correction

- Removed the static MBBS heading/badge from the shared professional-workspace HTML. Programme-specific title and section copy are supplied by the selected programme configuration.
- The page title now resolves to Pharmacy, MLS, Nursing, or MBBS according to the active programme.
- Hid Medicine-only clinical-connection and medical-diagram shortcuts outside Medicine & Surgery; the clinical mode label is changed to the relevant programme practice workflow.
- Added a Gemini fallback model (`gemini-3.8-flash`) when no explicit `AI_FALLBACK_MODELS` are configured, to recover from transient primary-model capacity errors. Explicit fallback configuration continues to take precedence.
- AI failures now return a sanitized diagnostic (provider, model, HTTP status, provider code) without exposing credentials.
- API health version reports 14.2.1.

Important: the remote API must be deployed from this server source for the AI fallback and diagnostic changes to take effect. The desktop installer alone cannot update the hosted API. Existing Supabase schema, accounts, sessions, and student records are not migrated or reset by this correction.
