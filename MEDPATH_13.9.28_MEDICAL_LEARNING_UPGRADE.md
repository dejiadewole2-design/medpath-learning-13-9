# MedPath Learning 13.9.28 — Medicine & Surgery Learning Upgrade

## Implemented in this source package
- Added Medical Diagram Library page with local schematic teaching diagrams for cardiovascular blood flow, nephron filtrate pathway, alveolar gas exchange, neuron signalling and insulin/glucose feedback.
- Added diagram search and category filters, labelled SVG display, and hand-off to the existing AI Tutor for explanation.
- Added Medical learning tools in the existing AI Tutor: Connect Concepts, Clinical Connections, Explain with a Diagram and Exam Connections.
- Expanded the tutor's system instructions to adapt explanations to the selected level and connect taught, current, untaught and advanced concepts across medical disciplines.
- Added a Professional MBBS pathway view for First, Second, Third and Final Professional subject groupings and common assessment formats, linked to the existing central examination centre.
- Added cross-topic relationship prompts for heart, kidney, diabetes, respiratory and nervous-system topics.
- Preserved the existing shared account, backend, AI endpoint, question banks, offline CBT/theory, notes and local records.
- Synchronized desktop and web `phase12.html` copies.

## Important scope and accuracy notes
- The diagrams included here are simplified original schematic teaching aids, not atlas-grade anatomical plates or diagnostic images.
- External Servier/OpenStax/Wikimedia assets are not bundled without per-image licence and attribution review. The UI documents the intended source integration.
- Professional-year placement is configurable/provisional and must be checked against the current IUO handbook.
- This upgrade does not claim to deliver 9,000 reviewed questions. It extends the existing central question-bank and AI generation workflow; question volume must be built and medically quality-reviewed in batches.

## Validation
- Run browser-script syntax checks and server tests before packaging.
- No live AI, Supabase, Render, clinical content review or packaged Electron runtime test has been performed as part of this source edit.
