CBT PRACTICE HUB - 100 LEVEL PHASE 2

This upgrade builds on the supplied Phase 1 project and keeps the existing subject HTML files unchanged.

NEW MANAGEMENT PAGES
1. Course Manager: add, edit and delete custom courses; assign a semester; search the course list.
2. Topic Manager: add, edit and delete topics within custom courses; filter by course.
3. Question Bank: add, edit and delete custom multiple-choice questions; search/filter by course and difficulty; view options, correct answer and explanation.
4. Question Bank backup: export custom content to JSON and import a JSON backup. Import adds courses with new IDs and does not overwrite existing course IDs.

DATA NOTES
- Custom courses/topics/questions continue to use the existing localStorage key: cbt-hub-custom-content-v1.
- Built-in subject files (biology.html, chm101.html, gst111.html, gst113.html, phy101.html) are preserved unchanged.
- The managers edit custom content only; they do not modify built-in question files.
- Data is stored locally in the Electron app's browser storage. Export backups regularly, especially before reinstalling or moving to another computer.

BUILD
Open PowerShell in this folder and run:
  npm install
  npm run build:win
Then launch:
  release\win-unpacked\CBT Practice Hub.exe

This is the 100-Level scope. Advanced medical learning modules are intentionally deferred.
