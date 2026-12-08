CBT PRACTICE HUB — PHASE 9
Network, account sign-in foundation, and AI question generation.

Frontend additions:
- Network & AI navigation page
- Backend health check and online/offline indicator
- Supabase email magic-link, Google and Apple sign-in controls
- Subject/topic/difficulty/count-specific AI question generation
- Preview, JSON export and save to custom Question Bank
- Local/offline study remains available

Backend:
- server/ contains an Express API starter
- Authenticated question generation endpoint verifies Supabase JWTs
- AI secret stays on the server
- Helmet, CORS allowlist, rate limits, input validation and request timeouts

IMPORTANT:
This is a deployable starter, not a live hosted service. Create/configure a Supabase project, enable Google/Apple OAuth and email delivery, deploy the API, add server environment secrets, and publish the frontend before public users can sign in or generate AI questions. The current release does not synchronise user data across devices. See README_PHASE9_NETWORK.md for full setup and security instructions.

Desktop build (PowerShell, from this folder):
  npm install
  npm run build:win

Open release\\win-unpacked\\CBT Practice Hub.exe
