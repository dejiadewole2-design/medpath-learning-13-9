MEDPATH LEARNING 13.0 — START HERE

1. Extract the ZIP into Documents. Keep your previous version until this release has been tested.
2. Open the extracted MedPath_Learning_13.0_Core_Desktop_Upgrade folder.
3. In PowerShell, run npm install, then npm run start.
4. From the programme workspace, use Quick actions (or Ctrl+K) to jump between modules.
5. Open Settings & Data → Data & Backup → Create full app backup before making major changes.
6. Use Restore full app backup to restore a supported MedPath 13.0 backup.

The desktop app uses a native Save/Open dialog for full backups. In browser mode it falls back to download/file selection.

For Windows installer creation, run npm run build:win after npm install succeeds. The installer has not been built or runtime-tested as part of this package.
