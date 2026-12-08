CBT PRACTICE HUB — 100 LEVEL PHASE 4

New features:
1. Progress Centre: combined summary of built-in course-paper results and custom CBT session results, with per-course averages and recent activity.
2. Study Planner: create dated study tasks, set estimated study minutes, mark tasks complete/reopen them, and delete tasks. Data is stored locally.
3. Full Data Backup and Restore: export all localStorage-based application data (custom content, results, study plan, profile and preferences) into one JSON file and restore it later.

Existing built-in subject files and question banks are preserved. Existing custom-content storage keys are retained.

INSTALLATION
1. Extract the ZIP.
2. Open the inner cbt_phase1 folder.
3. Open PowerShell in that folder.
4. Run: npm install
5. Run: npm run build:win
6. Launch release\win-unpacked\CBT Practice Hub.exe

IMPORTANT
- Data is stored locally on this computer/browser profile. Export a full backup regularly.
- Restoring a full backup replaces current local application data. Export current data first if needed.
- Phase 4 JavaScript is syntax-checked; complete Windows/Electron testing is still required.
