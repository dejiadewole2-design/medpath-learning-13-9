# MedPath Learning 13.9.15 — Free AI Backend Upgrade

## What changed

- Added a dedicated AI provider adapter (`server/ai-service.js`) for Gemini and explicitly configured OpenAI-compatible providers.
- Free-tier-only mode is enabled by default. The backend refuses to silently route requests to a paid provider. Gemini remains the default provider.
- Added bounded retry handling for transient provider errors and optional, administrator-configured Gemini model fallback via `AI_FALLBACK_MODELS`.
- Default Gemini model is `gemini-3.5-flash-lite`, matching the model previously tested successfully in this project. Model availability and free quota are controlled by Google and can change.
- Added authenticated `/api/ai/status` and `/api/ai/usage` endpoints. They expose safe configuration and quota information, never provider secrets.
- Added per-account daily request limits for AI Tutor, MCQ generation, theory generation, voice correction, and audio transcription.
- Added a Supabase migration that persists usage counters across Render restarts. If it has not yet been applied, the API uses a clearly identified in-memory fallback; those fallback counters reset when the service restarts.
- Usage tracking stores request counts only. It does not store prompts, responses, voice recordings, transcripts, or attachments.
- Fixed the Docker build to include every server JavaScript module, including `gradebook-core.js` and the new AI service.
- Added automated AI provider adapter tests and an npm test command.

## Free-tier safeguards

Default daily limits per authenticated account:

- All AI requests combined: 80/day
- AI Tutor: 40/day
- MCQ generation: 20/day
- Theory generation: 20/day
- Voice correction / note cleanup: 20/day
- Audio transcription: 10/day
- Optional web-grounded search: 10/day (disabled unless a search provider key is configured; do not add a paid key)

The per-feature limits are independent ceilings within the combined daily limit. These are MedPath application safeguards, not a promise of unlimited provider access. Provider-side free quotas, model access, rate limits, and availability still apply.

Optional environment variables:

- `AI_PROVIDER=gemini`
- `AI_MODEL=gemini-3.5-flash-lite`
- `AI_FALLBACK_MODELS=` comma-separated model IDs that the administrator has verified are available to the same API key
- `AI_FREE_TIER_ONLY=true`
- `AI_DAILY_LIMIT=80` (can be lowered; the server and SQL function cap it at 80)

Do not put API keys in the desktop app, source control, screenshots, or chat. Store them only in the Render service environment. Keep the Supabase service-role key out of this application; the app uses the publishable/anon key plus user JWT and Row Level Security.

## Supabase migration

Run `supabase/medpath_13_9_15_ai_usage.sql` in the existing Supabase SQL Editor. It creates the owner-scoped daily usage table and two RPC functions. It stores counts only.

## Local backend test

From the project root:

```powershell
npm --prefix server install
npm --prefix server run test
npm --prefix server start
```

The API listens on port 8787 by default. `/api/health` is public. `/api/ai/status` and `/api/ai/usage` require a valid signed-in student session.

## Deployment

Deploy the updated `server` folder to the existing Render service using the same deployment method already configured. Preserve the existing Render environment variables and add the new optional variables above. Do not replace the existing Supabase project URL or key. After deployment, confirm `/api/health` reports version `13.9.15` and the expected provider/model. Then test account sign-in, AI Tutor, MCQ generation, theory generation, voice correction, and audio transcription.

## Verification boundary

Source syntax and automated unit tests can be run locally without secrets. Live Gemini, Supabase quota RPC, and Render deployment cannot be verified from this archive because it does not contain the user's private API keys or cloud account credentials.
