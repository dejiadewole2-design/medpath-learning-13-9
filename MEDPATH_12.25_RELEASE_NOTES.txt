# MedPath Learning 12.25 — Programme & Curriculum Management

## Programme workspace verification and refinements
- Returning-student resume now recognises custom programmes as well as built-in programmes.
- Programme and academic-level data remain isolated by programme and level.
- Each level workspace exposes its own semester course structure.
- Students can hide unsuitable provisional catalogue entries without deleting their other study records.
- Students can add courses, import a CSV course list using `COURSE_IMPORT_TEMPLATE.csv`, and export the visible course structure.
- CSV import is scoped to the currently selected programme and academic level.
- Existing programme-specific notes, topics, study materials and progress remain separate.

## Important curriculum accuracy note
Built-in course lists are provisional learning roadmaps, not confirmed official IUO registration lists. Verify every course code, title, semester allocation and programme duration against the current departmental handbook before academic registration. The import/export tools allow the student to build the exact verified course structure.

## Verification
JavaScript syntax, HTML structure, programme-level routing and CSV helper checks were run during packaging. A full Windows Electron runtime and installer test still requires testing on the user's Windows machine. Online authentication and AI services still require their provider/backend configuration.
