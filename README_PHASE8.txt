CBT PRACTICE HUB — PHASE 8
Eight new advanced academic tools, including automatic academic-section question sorting.

NEW FEATURES
1. Automatic Academic Section Sorter: classifies custom Question Bank questions using their existing topic/course and wording cues, groups them by course and section, and allows manual correction. Ambiguous items remain unclassified for review.
2. Adaptive Test Builder: filters custom questions by course, academic section and difficulty, prioritising questions recorded in the Mistake & Error Log.
3. Mistake & Error Log: manually record difficult custom questions and remove them when mastered.
4. Study Notes: create and manage course-linked revision notes.
5. Formula & Definition Bank: store formulas, definitions, symbol meanings and course/section labels.
6. Exam Blueprint: view custom question distribution by course and academic section.
7. Question Quality Audit: flags exact duplicate wording and incomplete custom question records without changing or deleting them.
8. Question CSV Tools: bulk import valid MCQs into a selected custom course/topic and export the custom question bank to CSV.

IMPORTANT SCOPE
- Automatic academic-section sorting operates on questions in the custom Question Bank. The built-in CHM 101, PHY 101, BIO, GST 111 and GST 113 HTML paper libraries are preserved unchanged and are not automatically reclassified by this feature.
- Classification is rule-based, not an AI claim. It uses question wording and the question's existing topic as clues. Please review ambiguous/unclassified assignments.
- All new data is stored locally in localStorage under cbt-hub-phase8-v1. Question section assignments are stored as academicSection on each custom question. Existing custom content schema and keys are preserved.
- CSV import expects headers: question, optionA, optionB, optionC, optionD, answer, explanation, difficulty. It imports into the selected existing custom course/topic.
- Export a full backup from Settings > Data Management before upgrading.

INSTALL / BUILD
Open PowerShell in the inner cbt_phase1 folder (where package.json is located):
  npm install
  npm run build:win
Launch: release\win-unpacked\CBT Practice Hub.exe

Validation: inline JavaScript syntax is checked with Node.js. Complete Electron runtime and Windows build testing should be done on the target computer.
