# MedPath Learning 14.3.3 — implementation and deployment notes

## Implemented in this source release

### 1. Legacy CBT seed removal
- Removed the bundled `question-bank.seed.js` legacy question file and all active references to it.
- Added a browser-safe migration helper that removes only questions identified by the old `legacy-` ID prefix or `Existing course question bank` source marker.
- The migration retains AI-generated questions, student-added questions, course/topic structure, saved attempts, profile data and other academic records.

### 2. Ordinary CBT engine
- Added a reusable CBT engine with bounded attempt creation, A–D answer recording, question navigation, remaining-time calculation and automatic marking.
- The interface now provides a selectable time limit, countdown, direct question navigation, Previous/Next, submit confirmation, score/percentage, unanswered count, answer review and explanations.
- Active attempts are saved locally after answer/navigation changes and can resume with the original expiry time after reopening the app.
- Completed attempts are retained in local attempt history (latest 15 per programme and level).
- AI-generated MCQs continue to save to the central Question Bank and can launch a timed CBT using the saved questions.
- When there are no eligible local questions, the CBT displays an empty state; it does not invent questions or require AI to run an offline attempt.

### 3. Direct multi-provider AI backend
- Replaced the single-provider/model-only routing design with server-side direct adapters for Cloudflare Workers AI, Groq and Gemini.
- Added independent provider order settings for tutor, question generation, academic research, professional exams and voice.
- Added cross-provider failover for quota exhaustion, provider errors and transient failures. The academic task context is preserved in the same request when routing changes.
- Added Groq Whisper transcription and voice-provider failover.
- Image/PDF multimodal tutor requests are routed only to an explicitly eligible Gemini provider; text-only providers are not sent unsupported image payloads.
- Removed active FreeLLMAPI and generic OpenAI-compatible gateway support from the backend, environment template and AI tests.
- Provider credentials remain server-side. The desktop app does not need local model runtimes, FreeLLMAPI, Python, plugins or another AI application.
- `AI_FREE_TIER_ONLY=true` is the required mode. Setting it to false causes the router to fail closed; there is no paid-provider fallback.

### 4. Shared free-provider quota protection
- Added global per-provider daily caps in the backend and a Supabase RPC migration.
- Default server caps: Cloudflare 25 requests/day, Groq 80 requests/day, Gemini 20 requests/day. These are conservative MedPath caps, not provider-published guarantees.
- Apply `supabase/medpath_14_3_2_provider_quota.sql` to the existing Supabase project to persist shared provider counts across Render restarts. The same SQL is included in `supabase/schema.sql` for new installations.
- The existing per-student AI usage quota remains in place. No prompt, answer, audio or attachment content is written to the quota tables.

## Provider terms and free-tier cautions

- **Cloudflare Workers AI:** the Workers Free plan includes a daily 10,000-Neuron allocation; exceeding it stops further requests on the Free plan. A Workers Paid account can incur charges above its included allocation, so keep the Cloudflare account on Workers Free if MedPath must remain no-cost. Create a token with Workers AI access. The `CLOUDFLARE_FREE_PLAN_CONFIRMED` flag is an administrator attestation; the API cannot independently verify the Cloudflare billing plan.
- **Groq:** rate limits are organization/model-level and vary by model. The Free tier is not the same as the Developer tier; Developer tier usage is billed. Keep the account on Free and monitor its console. The `GROQ_FREE_PLAN_CONFIRMED` flag is an administrator attestation; the API cannot independently verify the billing tier. Groq's Services Agreement requires the account user/customer to be 18+ and says its services are not for consumer use; review the full agreement and applicable third-party model terms for MedPath's deployment.
- **Gemini:** the current Additional Terms (effective March 23, 2026) say the API user must be 18+ and prohibit use in an API client directed to or likely to be accessed by under-18 users. They also limit use to professional/business purposes, not consumer use, and prohibit use in clinical practice or to provide medical advice. Therefore Gemini is disabled unless `GEMINI_USE_COMPLIANCE_CONFIRMED=true` is explicitly set after the operator confirms the app's eligibility and intended use. Do not enable it for a mixed-age student application without appropriate confirmation.
- **OpenRouter free models:** not integrated. Its free plan currently has a 50-request/day cap and its documentation says free models are usually not suitable for production.
- **Cerebras Developer tier:** not integrated as a production fallback; its current pricing page describes that tier as for development/evaluation/experimentation and not intended for production.

## Required server environment variables

Set these in the Render service environment, never in the desktop app:

```env
AI_FREE_TIER_ONLY=true
AI_PROVIDER_ORDER=cloudflare,groq,gemini
AI_TUTOR_PROVIDERS=cloudflare,groq,gemini
AI_QUESTION_GENERATION_PROVIDERS=groq,cloudflare,gemini
AI_ACADEMIC_RESEARCH_PROVIDERS=cloudflare,groq,gemini
AI_PROFESSIONAL_EXAMS_PROVIDERS=groq,cloudflare,gemini
AI_VOICE_PROVIDERS=groq,gemini

CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_AI_MODEL=@cf/zai-org/glm-4.7-flash
CLOUDFLARE_FREE_PLAN_CONFIRMED=false

GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-20b
GROQ_TRANSCRIPTION_MODEL=whisper-large-v3-turbo
GROQ_FREE_PLAN_CONFIRMED=false

GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_USE_COMPLIANCE_CONFIRMED=false
```

Only set a provider's `*_FREE_PLAN_CONFIRMED` flag to `true` after checking that the account is actually on its free plan. Leave Gemini's compliance flag `false` unless its use is confirmed appropriate for the target audience and use case. Never set `AI_FREE_TIER_ONLY=false`.

## Verification status and limitations

- Server automated tests: 41 passing at the current checkpoint.
- JavaScript source syntax: checked for the backend, frontend inline scripts and shared modules.
- Frontend root/web copies: must remain identical; SHA-256 checks are part of release verification.
- Real provider requests are not verified because this archive does not contain Cloudflare, Groq or Gemini API credentials. Mocked adapter tests verify request construction and failover logic only.
- Supabase provider quota persistence is not verified until the new SQL migration is applied to the live project.
- Browser-level interaction is not yet verified in this build environment; the local headless browser is blocked by the execution environment's site policy.
- Existing Supabase accounts, authentication and student sync records were not intentionally modified.

### 5. Shared programme curriculum registry and syllabus-aware AI validation
- Moved the four existing course catalogues into `programme-curriculum.js`, shared by the desktop/web frontend and backend. The course rows were compared against the original catalogue objects and were preserved unchanged.
- Each programme now carries its own levels, semesters, degree-label metadata, source provenance, current-course-list verification status and official source links.
- The catalogue is explicit about uncertainty: Medicine is provisional; Pharmacy is provisional and the current IUO 2026/2027 admission material refers to Doctor of Pharmacy while the older prospectus describes B.Pharm; Medical Laboratory Science and Nursing course structures are historical 2016–2020 references. None is presented as a verified current course-registration list.
- Course selection now carries its semester as part of the selected identity. This prevents same-code entries in different semesters from being silently merged in the question bank.
- AI MCQ, theory and web-grounded question-generation endpoints now validate programme, level, course and semester against the shared registry. Courses from another level are rejected. A student-added course requires an approved course outline of at least 50 characters.
- AI question-generation prompts include the programme-specific tutor identity, course provenance and supplied course outline. The model must return an explicit scope decision; out-of-scope or insufficiently supported topics are rejected rather than silently replaced.
- The AI Tutor and Study Companion now accept an optional approved course outline and receive programme-specific curriculum provenance in their system context.
- The home workspace displays the programme's curriculum status and links to the official sources used for the provenance note.

Verification update: 48/48 server tests pass, including four-programme separation, level/semester validation, custom-course outline requirements and curriculum provenance. The four original course catalogues were compared against the extracted source objects and match exactly. Browser interaction remains unverified in this execution environment.

### 6. Programme-specific professional examination simulators
- Added a shared, source-labelled professional-exam configuration for all four programmes and a dedicated online exam session engine.
- Medicine & Surgery: First, Second, Third and Final Professional stages, with stage-specific subject domains and appropriate MCQ/SBA, SAQ, essay, clinical-case, OSCE, OSPE/spotter and viva formats. The four stage names follow the requested MedPath structure; exact current IUO level timing and subject allocation remain explicitly unverified and must be checked against the current College handbook.
- Pharmacy: separates undergraduate Pharmacy course/professional-practice simulation from the PCN Pre-registration Examination for Pharmacists (PEP). PEP is labelled post-internship, not a 500-Level undergraduate examination, and is offered as CBT/MCQ practice only; the current PCN PEP manual remains the controlling blueprint.
- Nursing: separates the NMCN General Nursing Professional Qualifying Examination pathway (including OSCE practice) from the Midwifery Final Professional Qualifying Examination pathway. The UI notes the NMCN indexing sequence and identifies midwifery CBT as practice; it does not invent an official midwifery OSCE blueprint.
- Medical Laboratory Science: First Professional and Final Professional stages use the historical IUO Prospectus 2016–2020 details, including 50 practical-related MCQs, practical/bench assessment and viva/oral components; the final-stage historical 50% pass rule is labelled historical and must be confirmed for current cohorts.
- The simulator generates stage- and format-specific MCQs, written questions, clinical/professional cases, OSCE/OSPE/practical stations and viva prompts. Written/station responses can be submitted to the AI examiner for formative marking against generated rubrics and checklists.
- Professional exam sessions are online-only. They are not added to the ordinary Question Bank, do not have offline exam-taking or offline marking, and are clearly labelled as practice rather than official council/university results.
- Large MCQ simulations are generated in batches of ten to avoid truncation; this is important for the 50-question MLS professional practice format.

Verification update: 64/64 server tests pass. Professional-exam configuration tests confirm four programme separation, stage/format validation, Pharmacy PEP post-internship status, MLS historical professional formats and Nursing General Nursing OSCE versus Midwifery CBT distinction. Session-engine tests cover timed sessions, response capture, navigation and automatic MCQ marking. Frontend inline JavaScript syntax checks pass in both copies. Live AI provider calls, browser interaction and current-cohort institutional exam verification remain outstanding.


### 7. Programme-specific diagram generation and trusted-source search
- Replaced the Medicine-only diagram navigation restriction with a shared Programme Diagram Library for Medicine & Surgery, Pharmacy, Nursing and Medical Laboratory Science.
- Added AI-generated concept maps, process-flow diagrams and comparison diagrams. The model returns a structured node/edge specification; MedPath renders it as sanitized SVG rather than inserting model-supplied HTML or SVG.
- Diagram prompts use the selected programme, level, course, semester and optional approved course outline. Course/level/semester validation is applied when a course is selected.
- Pharmacy diagram search includes PubChem 2D compound structures. All programmes can search Wikimedia Commons images with licence and attribution metadata. The library also provides official OpenStax and Servier Medical Art repository search links.
- AI-generated diagrams are explicitly labelled as unverified teaching schematics; they are not represented as atlas-accurate anatomy, validated chemical structures or clinical instructions. Students are directed to check labels and relationships against approved references.
- The built-in local schematic set remains Medicine-specific; the other programmes use AI concept diagrams and licensed-source search while programme-reviewed local illustration sets are developed.
- AI diagram generation has its own provider route (`AI_DIAGRAMS_PROVIDERS`) and uses the same free-tier-only routing and daily quota protections. Search uses public repositories and does not require a paid search API.

Verification update: 64/64 server tests pass, including safe SVG escaping, diagram node/edge validation and dedicated diagram-provider routing. Backend syntax, frontend inline syntax and desktop/web source parity checks pass. Live image repository requests and live AI diagram generation remain unverified until the service is deployed with approved provider credentials and tested in a browser.

### 8. Ordinary offline CBT, question-bank download and attempt sync
- Added an explicit “Download saved questions for offline use” action that downloads only the current programme and level’s cloud MCQ/theory banks and merges them into local banks without overwriting locally saved questions.
- The shared question-bank merge function keeps course code + semester + topic identity separate and deduplicates only within the same course/semester/topic. It preserves local questions and imports only new cloud questions.
- Fixed course-bank grouping so identical course codes in different semesters are not merged. Legacy questions without a semester are inferred only when the current catalogue has exactly one matching semester; ambiguous records are not silently placed into a selected semester.
- Offline MCQ and theory attempts continue to save locally. The existing active-attempt/history records are included in the owner-scoped cloud snapshot, so they sync when auto-sync is enabled.
- Added a persistent pending-sync marker and automatic reconnect retry. If the device is offline when an attempt changes, it queues the snapshot and uploads after reconnection.
- Added conflict protection: if another device has changed the cloud revision, auto-sync pauses rather than repeatedly attempting to overwrite it. The student must restore the latest cloud snapshot before upload resumes.
- Cloud snapshots now use a shared key allowlist. Authentication tokens, Supabase auth data, admin PINs, secrets, local recovery snapshots and internal sync/conflict markers are excluded. Older snapshots containing newly excluded local recovery records are restored with those records skipped, not rejected wholesale.
- The question-bank seed file remains removed. The migration removes the old 1,990-question legacy seed by its original `legacy-` IDs/source marker while preserving student-created questions, saved answers and attempt history.

### 9. Multi-provider cloud AI gateway reliability
- Audited the existing direct Cloudflare Workers AI, Groq and Gemini adapters and their role-specific provider lists. The deployment configuration already defines separate provider orders for Tutor, question generation, academic research, professional exams, diagrams and voice.
- Confirmed the gateway is server-side only and free-tier-only. Provider API keys remain backend environment variables; the desktop/web client does not contain provider secrets or require a local AI server.
- Updated `generateAIText` to return the provider result object consistently (text, actual provider, actual model and optional validated structured response). Fixed the AI Tutor response path to use the actual provider text/model instead of treating the result object as a string.
- Added structured-response validation inside the provider failover loop. Invalid JSON, incomplete question sets, malformed professional exam items, invalid diagram specifications or invalid marking reports cause the current provider/model to be retried and then fail over to the next configured free provider.
- Confirmed quota denial and transient provider errors move to the next eligible provider/model. If every approved free provider is unavailable or exhausted, the request fails closed; no paid fallback is selected.
- The provider confirmation flags remain `false` in `render.yaml`. This is intentional: an administrator must enter the actual keys and independently confirm that each account’s current free plan and terms permit MedPath’s student-facing use. No account eligibility or free allowance is assumed.

Verification update: 70/70 server tests pass, including direct provider endpoints, role-specific routing, quota failover, structured-response failover, diagram-provider routing, offline bank merging and cloud-sync key allowlisting. Backend and frontend syntax checks are passing. Live provider calls, Supabase revision-conflict behavior against the hosted database, and browser-level offline/reconnect tests remain outstanding.

### 10. Independent 100–600 Level workspaces for all four programmes
- All four supported programmes now expose separate 100, 200, 300, 400, 500 and 600 Level workspaces in MedPath.
- Existing built-in course lists were not extended with invented 600-Level courses. Where the source catalogue has no verified course list for 600 Level, the workspace opens empty and the student must add the current approved course and provide its course outline before syllabus-specific AI question generation is allowed.
- The curriculum notice explicitly says that a MedPath workspace does not establish the official duration of a programme or cohort. This avoids incorrectly claiming that every programme is six years.

Verification update: 71/71 server tests pass, including all-programme 100–600 workspace coverage and the rule that a missing 600-Level course list requires a student-supplied approved outline.

### 11. Multi-provider AI Tutor vision routing
- Extended the same server-side free-tier routing to image attachments. Image-capable Tutor requests now use the dedicated `AI_VISION_PROVIDERS` order rather than being hard-locked to Gemini.
- Added configurable vision model IDs for Cloudflare Workers AI (`@cf/qwen/qwen3.8-27b`), Groq (`qwen/qwen3.8-27b`) and Gemini. Cloudflare/Groq image requests use the direct chat-completions APIs; the route automatically fails over when a provider rejects or cannot process an image.
- PDF attachments remain restricted to an eligible Gemini document-capable route. Plain text attachments continue through the normal text-provider route.
- The provider flags remain administrator-controlled and false by default; model IDs are configurable because availability and free-tier eligibility can change.

Verification update: 75/75 server tests pass, including Cloudflare-to-Groq vision failover, Gemini-only PDF routing, structured-response failover and provider-role status. Official provider documentation currently lists Groq Qwen 3.8 27B image inputs and Cloudflare Workers AI Qwen 3.8 27B vision support; the model IDs are configurable if provider availability changes.

### Final programme-scope and source refinement
- Professional-exam generation now requires the AI examiner to return an explicit `in_scope` / `out_of_scope` decision for the selected programme, stage and subject. Out-of-scope requests are rejected without saving unrelated questions.
- Nursing qualifying simulators include practical and viva practice alongside the General Nursing OSCE and Midwifery CBT pathway. NMCN's current Examination Division information lists oral/practical examiners and distinguishes General Nursing and Midwifery qualifying examinations; the current council marking blueprint remains the final authority.
- Pharmacy PEP references now include the current PCN pharmacist registration page, which states the one-year internship requirement and the post-internship PEP route to full registration.

Final source verification: 75/75 server tests pass; all backend modules parse; all four inline-script blocks in both desktop and web frontends pass syntax checks; package manifests parse; shared desktop/web frontend and helper files are byte-identical. The Windows installer build and live Render/Supabase/browser testing have not been performed in this environment.
