# MedPath Learning 13.9.20 — Startup Splash Fail-safe

- Added an independent splash-screen timeout so a startup exception cannot leave the app displaying an endless loading animation.
- Added visible startup error reporting for uncaught JavaScript errors and unhandled promise rejections.
- Preserved the single native MedPath application and the existing local question banks.

This is a startup diagnostic/containment patch. It does not by itself prove that every feature or the remote AI backend is working.
