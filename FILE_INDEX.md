# File index

- `src/App/App.js` — `App` provides one party session across routes.
- `src/components/NavBar/HorizontalNavBar/HorizontalNavBar.js`, `src/components/FloatingNavBar/ActionsPill.tsx`, `src/components/FloatingNavBar/PlayerNavBar.tsx` — show `PartyButton` in the standard, floating, and player navigation.
- `src/routes/Details/Details.tsx` — `Details` resolves movie stream identifiers and shows when a title is shared with the party.
- `src/routes/Details/useDirectEpisode.ts` — `useDirectEpisode` builds episode back navigation for direct links. Party-driven links use their existing navigation history.
- `src/routes/Player/Player.js` — `Player` routes play, pause, and seek through the active party and retains local playback controls outside it.
- `src/routes/Player/useVideo.js` — `useVideo` observes position, buffering, and cache state and dispatches controls to the active video backend.
- `src/party/FILE_INDEX.md` — room state, shared playback, and player integration.
- `firestore.rules` — Firestore membership, room changes, playback grants, and expiry. `canDecorate`, `validSnowball`, `validDrift`, and `validPhoto` cover shared snow and member photos.
- `desktop/PartyDesktop.cs` — `PartyDesktop.Run` finds Stremio 5, starts the bundled UI, and keeps the desktop process connected to it.
- `desktop/StaticAppServer.cs` — `StaticAppServer` serves the packaged UI and limits requests to the local PC and the app directory.
- `desktop/StreamingEngineProxy.cs` — `StreamingEngineProxy` gives the bundled interface same-origin access to the installed local streaming service. `IsNativePlayerMediaRequest` sends mpv straight to the service; `CopyBody` streams and logs byte counts and disconnect causes.
- `desktop/PlaybackLog.cs` — writes bounded local streaming diagnostics without URLs, invite codes, or credentials.
- `desktop/package.ps1` — validates the cloud configuration, compiles the launcher, and creates the Windows ZIP.
- `tests/party-sync.test.mjs` — timeline and Firebase rules regression checks.
- `.claude/launch.json` — `party-emulators` (Firebase auth + Firestore emulators) and `party-dev` (webpack dev server with `PARTY_FIREBASE_EMULATOR=1` on port 8080) for local party testing in the browser pane.
- `src/routes/Player/ControlBar/styles.less` — `.control-bar-buttons-container` uses `overflow: visible` so the party reaction popover can open above the bar (the app hides overflow globally).
