# MedPath Learning 14.2.2 — General Audit & Repair Report

## Scope inspected
- Root desktop/web entry files: `index.html`, `launch.html`, `phase11.html`, `phase12.html`, course HTML files, manifest and service worker.
- Desktop runtime: `desktop/main.cjs`, `desktop/preload.cjs`.
- Backend: `server/index.js`, `server/ai-service.js`, `server/auth-session.js`, `server/gradebook-core.js`, `server/programme-profiles.js`, their test suites, environment example and deployment configuration.
- Supabase SQL files, package metadata, static deployment headers/redirects, and root-vs-web copies.

## Repairs made
1. Removed the unverified implicit Gemini fallback `gemini-3.8-flash`. The primary model remains the configured `AI_MODEL` (the supplied example is `gemini-3.5-flash-lite`). Additional models are only attempted when explicitly listed in `AI_FALLBACK_MODELS`; this avoids sending users to a model that may not be available to their key/region.
2. Added a regression test proving no fallback model is silently selected when none is configured.
3. Added a neutral custom-programme professional workspace fallback so an unrecognised/custom programme does not silently receive MBBS stages or stations.
4. Synchronized the static `web/` copies with the canonical root HTML/assets, including the three course pages that had diverged (`biology.html`, `chm101.html`, `phy101.html`).
5. Synchronized root, backend and web package versions to 14.2.2 and aligned web build metadata.
6. Corrected the Electron About dialog's stale 14.0.0 version label.
7. Bumped the service-worker cache namespace to 14.2.2 in both static copies.

## Automated verification
- Backend test suite: 23 passed, 0 failed.
- Node syntax checks: backend modules and Electron main/preload passed.
- Inline JavaScript syntax: 23 inline script blocks across 8 HTML entry/course files passed `node --check`.
- Root/web static asset copies compared after synchronization.
- Package versions checked: root 14.2.2, server 14.2.2, web 14.2.2.
- Source ZIP integrity checked before extraction; output ZIP integrity checked after packaging.

## Important limitations / items requiring live environment
- No production Gemini API key was available in this audit environment; a live provider response and quota/model availability could not be verified.
- No live Supabase credentials were used; account login, refresh-token rotation, database writes and existing student data were not modified or live-tested.
- No live Render/Cloudflare deployment was performed.
- No Windows installer was built in this environment. Build must be run on the user's Windows project after extracting this source.
- Official IUO curriculum, semester allocations, council rules and professional examination eligibility are still subject to confirmation against current official handbooks. The app labels configurable learning groupings as provisional.
- The audit does not certify every academic fact or every user workflow as defect-free; manual end-to-end testing on Windows and deployed services remains necessary.

## Data protection
No Supabase schema migration was applied. No `.env` file, API key, service-role key, student record, local backup or user account data was included or modified by this repair.
