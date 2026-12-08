CBT PRACTICE HUB — 100 LEVEL PHASE 1

This package preserves the existing subject question files and Electron desktop wrapper.

Phase 1 interface updates:
- Refined desktop shell and sidebar styling.
- Collapsible sidebar with icon-only compact state.
- Separate Dashboard, My Courses, Topics, Results & History, Course & Question Manager, Student Profile, and Settings pages.
- My Courses lists the existing built-in course files and user-added courses.
- Topics page supports searching built-in and user-added topics.
- Existing subject files and their examination logic are retained unchanged.

Important scope notes:
- The current Course & Question Manager adds custom courses, topics, and questions; it does not edit the original built-in question banks.
- Existing examination history and custom content remain local to the app's Electron/browser storage profile.
- This is the first interface phase. Dedicated study planner and advanced analytics are later phases.

BUILD ON WINDOWS
1. Extract the ZIP.
2. Open PowerShell inside the extracted folder (address bar > type powershell > Enter).
3. Run: npm install
4. Run: npm run build:win
5. Launch: release\win-unpacked\CBT Practice Hub.exe

Do not run npm install from C:\ or another folder outside the extracted project.


PHASE 12 EXAMINATION CENTRE UPDATE
- Examination Centre is divided into two distinct sections: 100 Level CBT and 200–600 Level Theoretical Questions.
- CBT access is enabled only when the selected workspace is 100 Level.
- Theory practice is enabled only for 200, 300, 400, 500 and 600 Levels.
- Theory questions and optional model answers can be added, viewed, and deleted. They are stored separately by academic level and included in level backup/restore.


MEDPATH LEARNING 13.1 — ACADEMIC GRADEBOOK
- Academic Gradebook records CA and examination marks, configurable assessment weights, course credit units, grades and GPA estimates.
- Records are separated by programme and academic level, can be edited/deleted, filtered by semester and exported as CSV.
- Configure the grading scale to match the current official department policy; default boundaries are examples only.
- Gradebook values are student-entered estimates, not official IUO results.
