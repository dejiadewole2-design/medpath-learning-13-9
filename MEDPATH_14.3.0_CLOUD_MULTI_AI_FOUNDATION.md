# MedPath Learning 14.3.0 — Cloud Multi-AI Foundation

## What changed

- Added an explicit OpenAI-compatible gateway mode to the server-side AI adapter (`AI_PROVIDER=openai-compatible`; `freellmapi` is accepted as an alias).
- Gateway calls use the existing secure `/api/tutor/chat` and AI question-generation backend routes. Provider credentials remain on the server; they are not placed in HTML or the Electron renderer.
- The default model for this mode is `auto`, allowing a compatible gateway to route to a model according to its own routing policy.
- The adapter captures optional `X-Routed-Via` / `X-Model-Used` response headers and the actual response model for diagnostics.
- The default Gemini free-tier-only policy remains enabled. An administrator must deliberately set `AI_FREE_TIER_ONLY=false` to enable an alternative gateway.
- Production gateway URLs must use HTTPS.
- `/api/ai/status` reports whether a gateway URL is configured and whether multi-model routing is available, without exposing credentials.
- Added `server/.env.example` with configuration guidance and deployment safety notes.

## Critical deployment limitation

The current FreeLLMAPI project documentation describes its gateway as local-first, single-user, and intended for personal experimentation/learning, not as a production inference service. Therefore this release does **not** deploy FreeLLMAPI publicly or claim that the current desktop gateway is suitable for MedPath's multi-student production workload. Do not expose the user's local `127.0.0.1` endpoint to Render or students. Before production, choose a gateway/provider arrangement whose licence and upstream provider terms permit the intended public multi-user use, with authentication, tenant isolation, rate limits, monitoring, and persistent secure secrets.

## Configuration for an approved compatible cloud gateway

Set these only after the gateway is deployed and approved for the intended use:

```env
AI_PROVIDER=openai-compatible
AI_BASE_URL=https://your-approved-gateway.example/v1
AI_MODEL=auto
AI_API_KEY=<server-side-secret>
AI_FREE_TIER_ONLY=false
```

Do not commit `.env` or secrets. Do not use `http://127.0.0.1:31415/v1` in Render; that address refers to the Render container itself, not the developer's Windows computer.

## Preserved

- Supabase authentication and student data schema were not changed.
- Existing Gemini integration remains the default.
- Existing audio transcription remains Gemini-only and is not silently redirected to a text-only gateway.
- Existing AI per-account quota middleware remains in place.

## Verification

- `node --test server/ai-service.test.js`: 11 tests passed.
- Full server test suite: see the release build verification accompanying this package.
- Live cloud gateway deployment and live student request: not performed in this environment.
