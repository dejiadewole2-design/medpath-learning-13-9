CBT PRACTICE HUB — PHASE 7
Six new advanced learning tools + five upgraded existing areas

NEW FEATURES
1. Smart Revision Coach — uses saved exam averages to rank courses needing attention and create a targeted study task.
2. Flashcards — create, review, flip, and delete question/answer cards.
3. Spaced Review Scheduler — schedules flashcards for review using Again/Hard/Good/Easy intervals.
4. Saved Questions — bookmark and remove custom Question Bank questions for quick revision.
5. Focus Timer — configurable focus intervals, pause/reset, five-minute break, and locally saved focus totals.
6. Syllabus Tracker — track coverage of the built-in 100-Level course topic outlines.

FIVE ADVANCED UPGRADES
1. Study Planner now supports task priority and stores priority with each task.
2. Progress Centre includes a direct activity/streak view.
3. Study activity view shows a 35-day examination activity grid and current streak.
4. Revision Coach analyses available saved course-paper and custom-exam scores to rank weak courses.
5. Learning tools share persistent local data: flashcards feed the spaced-review scheduler; bookmarks reference custom Question Bank entries; syllabus completion persists independently.

DATA AND COMPATIBILITY
- Existing built-in course HTML files are unchanged.
- Existing custom course/question storage keys are preserved.
- Existing examination histories and profile/settings storage are preserved.
- New feature data is stored in separate localStorage keys prefixed cbt-hub-.
- Export a full backup in Settings > Data Management before moving to another computer or restoring an older build.
- Syllabus checkmarks represent self-reported coverage, not verified mastery.
- Study streaks count recorded exam attempts, not offline study time.
- Focus timer totals are recorded only when a focus interval completes while the app is open.

INSTALL / BUILD
Open PowerShell inside this folder (the folder containing package.json):
  npm install
  npm run build:win
Launch:
  release\win-unpacked\CBT Practice Hub.exe

Validation: all inline JavaScript blocks passed Node.js syntax checks. The complete Electron UI/build must still be tested on Windows.
