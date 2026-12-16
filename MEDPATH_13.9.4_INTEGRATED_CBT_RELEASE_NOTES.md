# MedPath Learning 13.9.4 — Integrated CBT workspace

- CBT now opens as a section within the main MedPath workspace rather than navigating the top-level window to index.html.
- The outer MedPath Back/Home navigation remains available.
- CBT hides its duplicate sidebar and toolbar when embedded.
- CBT authentication now reads the shared `medpath.auth-session.v1` session used by the main MedPath app.
- Existing CBT question-bank and exam functionality remains in the CBT module.
- CBT remains restricted to 100 Level by the main app and the CBT module.

Implementation note: the CBT engine is hosted in a same-origin embedded frame to preserve its large, established question-bank and exam logic while integrating its visible workspace and navigation into MedPath. It is not yet a full single-document code consolidation.
