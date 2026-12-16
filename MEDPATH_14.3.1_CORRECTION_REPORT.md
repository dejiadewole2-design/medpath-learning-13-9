# MedPath Learning 14.3.1 — AI Gateway Reliability Corrections

## Corrections applied

1. **Accurate gateway status:** the AI configuration now reports `gatewayActive` only when an OpenAI-compatible gateway provider is selected, a gateway URL and server-side API key are present, and the administrator has explicitly set `AI_FREE_TIER_ONLY=false`. `/api/ai/status` uses this active state for `features.multiModelRouting`; a configured-but-blocked gateway is no longer presented as live multi-model routing.
2. **Accurate AI feature readiness:** tutor, MCQ, theory and voice text features are reported available only when the AI provider is configured. Gemini audio transcription and document-image support are reported only when the configured provider is Gemini and the AI is configured.
3. **Consistent provider default:** `/api/tutor/chat` attachment validation now defaults `AI_PROVIDER` to `gemini`, matching the provider adapter, health endpoint and response diagnostics. This prevents an unset provider variable from incorrectly rejecting PDF attachments while the default Gemini provider is active.
4. **Correct release diagnostic:** server startup log now identifies this release as 14.3.1 rather than the stale 13.9.16 label. The health endpoint and root/server/web package metadata are also aligned to 14.3.1.
5. **Regression tests:** added tests for blocked gateway status and the required three-part gateway activation condition.

## Verification

- Backend automated tests: **29 passed, 0 failed** (`node --test`).
- JavaScript syntax checks: all `.js` and `.cjs` files passed `node --check`.
- ZIP integrity: checked after packaging.

## Important deployment boundary

These are source-level corrections and automated tests. They do not prove that a real FreeLLMAPI-compatible hosted gateway is reachable, licensed for multi-student production use, or operational with your account. The production gateway remains intentionally disabled unless an administrator explicitly configures the HTTPS endpoint, server-side key and `AI_FREE_TIER_ONLY=false`. Do not put gateway keys in the desktop/web app or use a student's/local `127.0.0.1` address as the Render endpoint.

No Supabase schema, account, password, refresh-token, gradebook or student-data migration was performed by this correction.
