---
name: release-update
description: Release a new version of the Stremio Party Windows app. Raises the version, builds and checks the ZIP, and uploads it to Firebase Storage so open apps offer the update. Use when the user asks to release, publish, ship or upload a new version or update of the app, or to build the Windows ZIP.
---

# Release an update

Run every command from the repository root, through the `command-runner` agent. Stop at the first failure and report it. Never print the Firebase config, tokens or account emails, and never commit unless the user asks.

If the user asked only for the ZIP, stop after step 5.

## 1. Check that the folder is ready

- The ZIP contains whatever is in the folder, committed or not. If another session is still working here, tell the user and wait for their answer.
- Read the published version. A 404 means that nothing is published yet.

  ```bash
  curl -s "https://firebasestorage.googleapis.com/v0/b/stremio-party-ba86f.firebasestorage.app/o/releases%2FStremio-Party-Windows.zip" | grep '"version"'
  ```

## 2. Raise the version

`desktop/version.txt` holds one whole number. Set it to the published version plus one. Leave it if it is already higher than the published version.

## 3. Test

```bash
node --test tests/*.test.mjs
```

The Firebase rules tests are skipped without the emulators. If `firestore.rules` changed, run them with the emulators too, as described in `WATCH_PARTY.md`.

## 4. Build

`pnpm` may be missing from the agent's shell, so call webpack directly. It is the same as `pnpm build`. Run this as one PowerShell call, because the variables do not last between calls.

```powershell
Remove-Item Env:PARTY_FIREBASE_EMULATOR -ErrorAction SilentlyContinue
$env:PARTY_FIREBASE_CONFIG = Get-Content -Raw '.\.stremio-party.firebase.local.json'
$env:PARTY_DESKTOP_BUILD = '1'
& .\node_modules\.bin\webpack.cmd --mode production
if ($LASTEXITCODE -ne 0) { throw 'The build failed.' }
.\desktop\package.ps1
```

Two warnings about asset size are normal.

## 5. Check the ZIP

Open `dist/Stremio-Party-Windows.zip` read-only and confirm that:

- `Stremio Party/app/version.txt` holds the new number. Entry names may use backslashes.
- `Source.zip` inside it has no `.secret.local`, `.env`, `.stremio-party.firebase.local.json` or `settings.local.json`.

## 6. Ask before going live

Tell the user what is about to go live and suggest that they open the new app first. Ask once for a clear yes that covers the upload and any deploy below. Skip the question only if they already approved publishing this exact ZIP.

Deploy only what changed since the last release, before the upload, because the new app may depend on it. Friends on the old version keep using the same rules and bot, so check that the changes still work for them.

- `firestore.rules` or `storage.rules`:

  ```bash
  firebase deploy --only firestore:rules,storage --project stremio-party-ba86f --non-interactive
  ```

- `functions/`:

  ```bash
  firebase deploy --only functions --project stremio-party-ba86f --non-interactive
  ```

- `hosting/`:

  ```bash
  firebase deploy --only hosting --project stremio-party-ba86f --non-interactive
  ```

- The Discord command list in `functions/commands.js`: also register it, as described in `WATCH_PARTY.md`. The bot token may only pass through the pipe.

If a permission check blocks a deploy or the upload, do not work around it. Tell the user what was blocked and give them the command.

## 7. Upload

```powershell
.\desktop\publish.ps1
```

It refuses a version that is not higher than the published one. It needs the Google Cloud CLI, signed in as an owner of the project. If sign-in is missing, ask the user to run `gcloud auth login`.

## 8. Confirm

Both hashes must match, and the first command of step 1 must show the new version.

```bash
curl -s "https://firebasestorage.googleapis.com/v0/b/stremio-party-ba86f.firebasestorage.app/o/releases%2FStremio-Party-Windows.zip?alt=media" | sha256sum
sha256sum dist/Stremio-Party-Windows.zip
```

Then report the version, whether the download matches, what was deployed, and what was not tested. Version 2 and later offer the update by themselves. Friends on an older copy need this link:

```text
https://firebasestorage.googleapis.com/v0/b/stremio-party-ba86f.firebasestorage.app/o/releases%2FStremio-Party-Windows.zip?alt=media
```
