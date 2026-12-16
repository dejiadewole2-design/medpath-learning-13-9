# MedPath Learning 14.2.0 — Programme-Specific Academic Workspaces & AI Tutors

## Implemented in this build
- Four server-enforced AI tutor identities: Medicine & Surgery, Pharmacy, Medical Laboratory Science, and Nursing.
- Each tutor has a distinct subject domain, reasoning workflow, vocabulary, assessment alignment, and scope/safety boundaries.
- The API resolves the selected programme server-side and rejects unrecognised programmes rather than silently assigning the Medicine tutor.
- Per-request learner context includes programme, academic level, course, topic, semester, course objectives (when supplied), and learner progress/weaknesses (when supplied).
- Client-side universal MBBS-oriented knowledge-graph instruction was removed; programme-specific teaching and assessment context is now used.
- Programme-aware AI chat, archive and mastery storage remains scoped by programme, level, course and topic. Existing stored student records are not reset or migrated destructively.
- The programme-specific professional/practical assessment centre remains discipline-aware, including Pharmacy dispensing/formulation/pharmaceutical-care stations, MLS specimen/microscopy/analytical/QC stations, Nursing assessment/care-plan/clinical-skills stations, and MBBS clinical/OSCE/spotter stations.
- The current programme catalogues and level-specific workspace data remain intact; authentication, Supabase schema, gradebook records and saved notes are not modified.
- Web copies of the updated launch and phase12 pages are synchronized with the desktop copies.

## Important curriculum note
Course catalogues are learning-workspace starting structures, not a verified official IUO handbook. The app and AI must not claim provisional course lists, semester allocations, professional examination stages or generated questions are official. Course objectives should be supplied from the current approved IUO course outline before they are treated as authoritative.

## Validation
- `node --test` in `server`: 22 tests passed, including four tutor identity, programme separation, course-context and unknown-programme rejection tests.
- `node --check server/index.js` and `node --check server/programme-profiles.js`: passed.
- Frontend inline JavaScript syntax checks: performed separately during packaging.
- Live Supabase/Gemini deployment and Windows installer build: not performed in this environment. Existing credentials and cloud data were not touched.
