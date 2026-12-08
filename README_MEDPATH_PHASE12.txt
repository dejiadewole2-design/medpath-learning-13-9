MEDPATH LEARNING — PHASE 12 COMPLETE SOURCE PACKAGE

This is a FULL PROJECT PACKAGE, not a patch/overlay. It includes the existing CBT Practice Hub project source, Phase 11 learning/admin pages, and the new Phase 12 six-level academic workspace.

INSTALL FRESH:
1. Extract the ZIP.
2. Open PowerShell in the extracted MedPath_Phase12\cbt_phase1 folder (the folder containing package.json).
3. Run: npm install
4. Run: npm run build:win
5. Launch: .\release\win-unpacked\MedPath Learning.exe

The previous project is not overwritten. Keep it as a backup until this build is tested.

Academic Levels opens the new 100–600 Level workspace. Notes, study sessions, tasks and completion records are stored separately per level in local browser storage. Export/restore is provided per level.

Curriculum: 100L and 200L entries follow the available IUO course roadmap. 300L/400L/clinical-stage content is presented as course areas/rotations where exact current IUO codes or semester placements were not verified. Confirm against the current IUO handbook before treating as official.

Existing CBT exam, profile, settings, question bank and other tools remain in the main application. The new page links back to the main application. AI Tutor is a prepared interface only; the live /api/tutor/chat backend is not deployed. Cloud sync/auth depends on the existing backend/Supabase configuration and is not newly certified by this package.
