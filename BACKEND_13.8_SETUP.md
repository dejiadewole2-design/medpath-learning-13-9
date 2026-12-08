# MedPath Learning 13.8 — Backend Foundation

This release builds the server/database foundation for the Academic Gradebook in 13.7. It does **not** yet switch the gradebook screen from local storage to cloud sync; that is a separate client integration step after the backend is configured and tested.

## Free backend recommendation

Use **Supabase Free** for PostgreSQL + student authentication + Row Level Security. The current official free tier lists $0/month, 500 MB database, 50,000 monthly active users, 5 GB egress and 1 GB file storage. Free projects may pause after one week of inactivity. Quotas and terms can change; check the official pricing page before deployment: https://supabase.com/pricing.

The gradebook itself does not need a paid AI provider. AI Tutor/question generation is a separate optional service and may require a paid provider key. Do not add a card or enable paid usage just to use course registration, assessments, GPA/CGPA, or transcript records.

The existing Node/Express API can be tested locally at no cost. For a public API host, Render currently offers a free web-service tier but sleeps after 15 minutes idle and may take about a minute to wake; it is suitable for testing, not dependable production. See https://render.com/docs/free. A later deployment can move the gradebook endpoints to Supabase Edge Functions or Cloudflare Workers if always-available free hosting is needed.

## Backend capabilities added

- Authenticated per-user gradebook retrieval and save endpoints.
- Separate gradebook record per student, programme and academic level.
- Course registration/status, session, semester and credit units.
- Multiple assessment components with score and weight.
- Server-side assessment-weight validation and weighted-score calculation.
- Server-side grade and grade-point derivation from the student's configured scale; client-supplied grade/score values are not trusted.
- GPA/CGPA inputs remain reproducible from validated completed course records and credit units.
- Optimistic revision checks prevent a second device from silently overwriting a newer save.
- Row Level Security (RLS) restricts reads to the authenticated owner. Writes use a security-invoker PostgreSQL function and authenticated JWT.
- No service-role key is needed or allowed in the desktop app.

## 1. Create the free Supabase project

1. Create a project at https://supabase.com.
2. In Project Settings → API, copy the Project URL and publishable/anon key.
3. Open SQL Editor and run the existing `supabase/schema.sql` if it has not already been installed.
4. Then run `supabase/gradebook_13_8.sql`.
5. Confirm `user_academic_gradebooks` exists and RLS is enabled. Do not disable RLS.
6. Configure Supabase Auth email sign-in and allowed redirect URLs before testing account access.

## 2. Configure and run the API locally

In the `server` folder:

```powershell
Copy-Item .env.example .env
notepad .env
npm install
npm start
```

Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `.env`. `AI_API_KEY` is optional for gradebook endpoints; it is only needed for AI features. Keep all secrets in the server environment. Never put a Supabase service-role key in the app.

Health check: `http://localhost:8787/api/health`.

## 3. API contract

All gradebook endpoints require `Authorization: Bearer <Supabase access token>`.

- `GET /api/gradebook?programmeKey=medicine&level=100`
  - Returns `{ gradebook, revision, updatedAt }`; an empty gradebook returns `gradebook: null` and revision `0`.
- `GET /api/gradebook/summary?programmeKey=medicine`
  - Aggregates all saved academic levels for that programme and returns a credit-weighted overall GPA estimate plus semester summaries. It includes only completed courses in the gradebook records.
- `PUT /api/gradebook`
  - JSON body: `{ "expectedRevision": 0, "gradebook": { "programmeKey":"medicine", "programmeName":"Medicine & Surgery", "level":"100 Level", "bands":[...], "records":[...] } }`.
  - On success returns the validated and server-calculated gradebook with its new revision.
  - Returns HTTP 409 if another device has saved a newer revision; the client must fetch and reconcile instead of overwriting.
  - Returns HTTP 422 for invalid assessment weights, scores, credit units, grade bands, duplicate courses or malformed records.

The database write function checks the signed-in user identity and uses revision matching; clients cannot choose another user ID. The payload supports up to 500 course records per programme/level and up to 20 assessment components per course. Completed courses require all assessment scores and weights totaling 100%. Non-completed courses do not contribute to GPA. GPA calculations in the UI use completed course grade points multiplied by credit units.

## 4. What is not live yet

- The 13.7 gradebook UI still saves locally. The cloud endpoints are ready, but the next integration update must connect sign-in session tokens, add explicit Cloud Load / Cloud Save / conflict handling, and preserve offline local records.
- The backend cannot be called from other devices until the API is deployed and the app is configured with its HTTPS URL.
- The SQL migration cannot be installed from this ZIP; the project owner must run it in their Supabase SQL Editor.
- This is a student-owned learning record, not an official university result system or transcript issuer.

## Safety and backup

Keep using the in-app JSON backup and a separate full application backup. Supabase Free does not include automatic database backups. Do not store passwords, medical patient records or other sensitive third-party information in gradebook notes.
