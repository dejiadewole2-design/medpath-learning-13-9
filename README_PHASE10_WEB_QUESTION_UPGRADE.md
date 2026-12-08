# Phase 10 — Topic Manager & Web Question Upgrade

## Topic Manager improvements
- Normalises missing topic/question arrays to avoid crashes on older custom-course records.
- Adds topic search/filter, clearer status messages, and safer add/edit/delete flows.
- Supports moving a topic to another custom course while preserving its questions.
- Adds **Fetch web questions** beside each topic.

## Web question fetching
- Searches web sources through Tavily from the backend (not directly from the desktop app).
- Uses the configured AI provider to create original 100-level practice questions grounded in the returned source excerpts.
- Each question retains source title/URL references and is marked for student review.
- The user must approve saving the fetched questions into the selected topic.
- It does not promise that the source material is an official IUO question paper. It does not copy question banks verbatim. Verify every answer against lecturer notes and official course materials.

## Required Render configuration
1. Create a Tavily API key from Tavily.
2. In Render, open the existing `cbt-practice-hub` backend service.
3. Open **Environment** and add `TAVILY_API_KEY` with the key value.
4. Save changes and redeploy the service. Keep `AI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` configured as before. Never put secret keys in the desktop app or GitHub repository.
5. Push this project update to the connected GitHub repository so Render deploys the updated server endpoint.

The app's existing online AI question generator remains available. Web question fetching requires internet access, a signed-in account, the deployed updated backend, and the Tavily key. Offline practice and local question management remain available without these services.
