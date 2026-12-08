# MedPath Learning 13.9 — Complete Network Foundation

This release connects the application to a real hosted network architecture. It is a deployable foundation, not a service that is already hosted. You must create your own free Supabase and Render accounts, run the SQL migration, and add your own provider keys.

## What is connected in the application

- Email/password account creation, sign-in, session refresh, sign-out and password recovery through Supabase Auth.
- Authenticated AI Tutor across the seven tutor modes.
- Authenticated AI voice transcript repair and Notes correction endpoints.
- A provider adapter supporting Google Gemini API and OpenAI-compatible providers.
- Full application cloud snapshot sync for MedPath local records: profile, programme workspaces, course/topic structures, notes, planner, revision, study progress, CBT history, AI learning profile and local gradebook data.
- Dedicated cloud gradebook records by user, programme and academic level, with server validation and revision conflict detection.
- Manual upload/restore and optional debounced auto-upload. Authentication tokens and backend configuration are excluded from cloud snapshots and local backup exports.
- Health endpoint for backend, authentication, AI and cloud availability.
- Offline study remains available when the network is unavailable.

## Free stack recommended

1. **Supabase Free** — PostgreSQL database, authentication and Row Level Security. Free tier currently includes 500 MB database, 50,000 monthly active users and 1 GB file storage; free projects may pause after one week of inactivity and have no automatic backups. Check the current official limits before launch: https://supabase.com/pricing
2. **Render Free Web Service** — hosts the Node API with HTTPS. Free services sleep after 15 minutes without traffic and can take about a minute to wake. It is suitable for testing/hobby use, not guaranteed production uptime: https://render.com/docs/free
3. **Google AI Studio Gemini API Free Tier** — optional AI provider. Model availability and rate limits can change. The free tier's data-use terms differ from paid tiers; Google states free-tier content may be used to improve products. Do not submit patient-identifiable, confidential, or sensitive personal information. Verify current terms and quotas: https://ai.google.dev/gemini-api/docs/pricing

The hosting/database can be free within quotas. AI use is not guaranteed unlimited or permanently free.

## Step 1 — Create Supabase project

1. Create a project at https://supabase.com/dashboard and select the Free plan.
2. Choose a database region reasonably close to your expected students.
3. Open Project Settings → API. Copy the Project URL and the publishable/anon key. Do not copy the service-role key.
4. Open SQL Editor → New query. Paste the entire contents of `supabase/medpath_13_9_all_backend.sql` and run it.
5. Open Authentication → Providers → Email. Enable email/password sign-in. Decide whether email confirmation is required.
6. In Authentication → URL Configuration, configure your deployed frontend URL as the Site URL and add any recovery/redirect URLs used by your deployment.
7. For dependable email confirmation and password recovery, configure a supported SMTP provider if the built-in email limits are insufficient.

## Step 2 — Create a free Gemini API key (optional AI)

1. Open https://aistudio.google.com/app/apikey and create an API key.
2. Treat the key as a secret. Do not paste it into MedPath's desktop UI, source code, screenshots or public repository.
3. Put it only in the Render server environment variable `AI_API_KEY`.
4. Use `AI_PROVIDER=gemini` and `AI_MODEL=gemini-3.8-flash` initially. If that model is not enabled for your project, choose a currently available Flash model in AI Studio and set its exact model ID.
5. If you do not add an AI key, account login and cloud sync can still work; AI endpoints report that the provider is not configured.

**Privacy note:** The current Gemini free tier may use submitted content to improve Google products. Do not paste real patient data, passwords, private records, or confidential university material. Use fictional clinical cases.

## Step 3 — Deploy the API on Render

1. Put this project in a private GitHub repository. Do not commit `server/.env`, API keys, tokens, or credentials.
2. In Render, choose New → Blueprint and connect the repository containing `render.yaml`.
3. Render should detect `render.yaml` and create `medpath-learning-api`. Confirm the Free plan.
4. In the service's Environment settings, add:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_ANON_KEY` = your Supabase publishable/anon key
   - `AI_API_KEY` = your Gemini key (optional)
   - `AI_PROVIDER` = `gemini`
   - `AI_MODEL` = `gemini-3.8-flash` (or an available model ID)
   - `ALLOWED_ORIGINS` = exact hosted frontend origin(s), comma-separated; for the Electron desktop file origin, leave it out because requests are bearer-token protected and Electron uses a null origin
5. Deploy. Copy the service URL, e.g. `https://medpath-learning-api.onrender.com`.
6. Open `https://YOUR-API-DOMAIN/api/health`. It should return `status: healthy`, `version: 13.9.0`, and service configuration flags.

Render Free can sleep after 15 minutes idle. The first request after sleep may be slow. This is a free-plan limitation, not a MedPath fault.

## Step 4 — Connect MedPath

1. Open MedPath 13.9.
2. At the welcome page choose **Sign in / Create account**.
3. Paste the Render API HTTPS URL and select **Test connection**.
4. Create your student account using an email and password. If email confirmation is enabled, confirm the message before signing in.
5. In the workspace, open Settings → Network & Account. The same API address is saved on that device.
6. Sign in, then choose **Sync this device to cloud** to upload your existing MedPath records. On a second device, sign in to the same account and choose **Restore from cloud**.
7. Use the gradebook's **Save to cloud** and **Load from cloud** buttons for the dedicated academic gradebook store.

## Step 5 — Publish the web frontend (optional)

Publish the static files from `cbt_phase1/web` using Cloudflare Pages or another static host. Set the API's `ALLOWED_ORIGINS` to the exact HTTPS origin. Add that origin to Supabase Authentication URL Configuration. Do not publish `server/.env`.

## Network architecture

`MedPath desktop/web app → HTTPS Render API → Supabase Auth + PostgreSQL`

`MedPath AI Tutor / voice / question generation → HTTPS Render API → Gemini or OpenAI-compatible AI provider`

The app never contains the AI provider key or Supabase service-role key. Supabase Row Level Security and per-request JWT verification isolate student data.

## Data and security notes

- Cloud sync is initiated by the signed-in student. Auto-upload is optional and off by default. Restore is a separate, confirmation-gated action.
- Full sync stores a snapshot up to 5 MB per save. Very large files should remain in local backups or be moved to a dedicated storage service in a later phase.
- Gradebook cloud writes use optimistic revisions to detect another device's changes. On conflict, load the latest cloud copy before saving again.
- Local app data remains available offline. No automatic merge of conflicting local/cloud records is attempted.
- Session refresh tokens are stored locally by the current web/desktop client and excluded from exports/sync. For shared/public computers, sign out after use.
- Supabase Free does not include automatic database backups. Export regular full application backups and consider an independent database backup before real institutional use.
- The current free stack is a prototype/hobby deployment. Do not use it as a formal university records system or for regulated clinical/patient data without an appropriate security, privacy, availability and compliance review.

## Local API development

```powershell
cd server
npm install
Copy-Item .env.example .env
# Fill in Supabase values; keep .env private
npm start
```

Then configure `http://localhost:8787` in MedPath's Network & Account settings.
