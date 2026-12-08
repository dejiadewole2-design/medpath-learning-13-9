MEDPATH LEARNING 12.10.0 — PROFILE ONBOARDING & VOICE-READY AI TUTOR

Changes in this update:
- Added a required first-run student profile gate (full name and valid email) before programme selection. Institution and phone are optional. Profile data is stored locally on the device.
- Kept programme selection as a distinct interface; selecting a programme opens its separate academic-level workspace.
- Kept AI Tutor as a student-facing item in the programme workspace sidebar, separate from Administrator controls.
- Added microphone speech-to-text controls, language selection, stop control, and text-to-speech playback for tutor replies.
- Removed the Student Profile shortcut from the CBT sidebar; profile capture now happens at app entry.

Important limitations:
- The AI tutor backend is not deployed/configured by this update. Speech capture is available only where Chromium speech recognition is supported; speech playback uses device text-to-speech. Real AI answers require a server-side tutor endpoint.
- The language selector chooses the browser speech-recognition locale. It does not itself translate speech. Automatic translation requires a translation service/API connected securely on the server. Language availability varies by OS and speech service.
- Profile information is local to this device; this is not secure account authentication or cloud synchronization.
- Existing course management remains inside the selected programme and level workspace. Course catalogues remain subject to verification against the current IUO handbook.

Install/test: run npm install, then npm run start. Build installer with npm run build:win.
