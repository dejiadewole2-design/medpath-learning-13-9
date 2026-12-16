# MedPath Learning 14.0.0 — Network, Persistent Login & AI Rebuild

## Authentication/session rebuild
- Refresh tokens are opaque provider-issued values. The API and both desktop/web clients now validate that a token is present rather than incorrectly rejecting short legacy Supabase refresh tokens.
- Login and refresh responses are normalized across flat and nested GoTrue payloads, including expiry metadata.
- Refresh calls have a dedicated rate limit so normal session renewal does not consume the interactive login attempt budget.
- Existing single-refresh-owner coordination remains in place; the desktop launch page restores the remembered profile and leaves token renewal to the learning workspace.
- Transient network/provider failures preserve the previous local session. Explicit sign-out remains the only normal path that clears it.

## AI service reliability
- AI model selection is centralized in the provider adapter for question generation and tutoring.
- Tutor errors distinguish timeouts and provider busy/quota conditions without exposing credentials or raw provider URLs.
- Gemini free-tier configuration and administrator-defined fallback model list remain supported.
- Existing chat, audio transcription, voice cleanup, note cleanup, question generation, quotas and attachment workflows are retained.

## Data safety
No Supabase schema reset, user deletion, account migration, local-storage wipe, or student-data reset is included. No `.env` or credentials are packaged.

## Build
From the project root on Windows:

```powershell
npm install
npm run build-win
```

The hosted API must also be redeployed from the `server` root for server-side authentication and AI changes to take effect. Set its existing Render environment variables in the Render dashboard; do not commit `.env`.

## Verification
Run `npm run api:test` from the project root. The included tests cover token normalization, opaque short refresh tokens, gradebook validation and AI provider failover. A live login/refresh cycle and real Gemini request still require the owner's live Supabase/Gemini configuration and must be tested after deployment.
