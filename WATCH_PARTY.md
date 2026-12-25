# Watch Party on Windows

## Share the Windows app

Send `dist/Stremio-Party-Windows.zip` to your friends. Everyone installs Stremio 5 for Windows, extracts the full ZIP, and opens **Stremio Party.exe**. Exit any existing Stremio window from the system tray first. The app serves its bundled interface from each PC and connects to the shared Firebase project for party sync.

To regenerate the ZIP after changing the app, build with the project's public Firebase configuration and run the Windows packaging script from the checkout.

```powershell
Remove-Item Env:PARTY_FIREBASE_EMULATOR -ErrorAction SilentlyContinue
$env:PARTY_FIREBASE_CONFIG = Get-Content -Raw '.\.stremio-party.firebase.local.json'
$env:PARTY_DESKTOP_BUILD = '1'
pnpm build
.\desktop\package.ps1
```

## Publish an update

Open apps offer a new version once its ZIP is in Firebase Storage. Install the Google Cloud CLI and sign in with `gcloud auth login` once. Deploy the Storage rules once too.

```powershell
firebase deploy --only storage --project stremio-party-ba86f
```

Set the bucket to delete party photos after a day, also once. This replaces any other lifecycle rules of the bucket.

```powershell
gcloud storage buckets update gs://stremio-party-ba86f.firebasestorage.app --lifecycle-file=storage.lifecycle.json --project stremio-party-ba86f
```

In Claude Code, `/release-update` does the steps below and asks before anything goes live.

1. Raise the number in `desktop/version.txt`.
2. If `firestore.rules`, `storage.rules` or `functions/` changed, deploy them.
3. Build the ZIP as shown above.
4. Upload it.

   ```powershell
   .\desktop\publish.ps1
   ```

Versions without this check, such as the first ZIP you sent, cannot see updates. Send those friends the new ZIP yourself.

## Run locally for development

Install Node.js 22 or later, pnpm 11, the Firebase CLI and Java for the emulators, and Stremio v5 for Windows. Run these commands from the checkout.

```powershell
pnpm install --frozen-lockfile
firebase emulators:start --only auth,firestore,storage,functions --project demo-stremio-party
```

Start the fork in another PowerShell window.

```powershell
$env:PARTY_FIREBASE_EMULATOR = '1'
pnpm start
```

Exit the existing Stremio app from the system tray before launching the same Windows shell against the party build. This command uses the default installation path.

```powershell
& "$env:LOCALAPPDATA\Programs\Stremio\stremio-shell-ng.exe" --webui-url=http://127.0.0.1:8080/
```

You can also open `http://127.0.0.1:8080/` in two separate browser profiles for a local smoke test. Use the same movie or episode, with a stream each profile can play.

## Watch together

1. On Home or the player, open **Watch Party**, enter a display name, and select **Create party** and **Copy code**.
2. Guests open **Watch Party**, enter a display name and the code, then select **Join**. Guests can join before a title is picked.
3. The host opens a movie or selects an episode. Guests are sent to its stream picker automatically each time the title changes. Everyone picks a stream for the same cut in the built-in player.
4. The host can reopen **Watch Party** to let each guest play and pause, seek, or send texts, turn on **Ready check**, change the prebuffer, make someone else the host, kick guests, or end the party. If the host disappears for a minute, a guest can select **Become the host**.
5. Set your name and picture once under **Me** in **Watch Party**, even before joining. They are saved on your PC and used in every party. Click anyone's photo to enlarge it.
6. From December to February, play with the snow on the seek bar: move the cursor through it to pile it up, drag from it to roll a snowball, drop balls on each other to build a snowman, flick one upward to throw it at the screen, or flick one sideways to knock down a snowman. Only you see your snow.
7. For Discord calls, open **Discord** in **Watch Party**, select **Connect Discord**, and click **Authorize** in Discord. Under **When people talk**, turn on **Lower my movie volume** to hear people over the movie. The host can also turn on **Pause the movie for everyone**; guests do not need to connect for that. **Names over the movie** adds an overlay with your call; change its look there, or drag it in the player. All of these need the Windows app and the Discord desktop app. The Discord app's owner must first add each person who connects under **App Testers** in the Discord Developer Portal, and that person must accept the invite.
8. To return to an active room, select **Rejoin** under **Recent parties**. The five most recent parties are saved on the current device.

9. To invite people through Discord, type `/connect` in the server, enter the code in **Watch Party** under **Discord**, **Discord server**, then select **Share to Discord** on a movie or episode. Friends click **Watch together** to join.

10. To show a text over the movie, type `/text` in the server, write a message, and pick a style and a length if you like. You must be in the party and have used `/connect` once. The host, and guests the host allows, can also use the text button in the player.

11. To choose a movie, type `/poll`. To plan a movie night as a Discord event, type `/schedule`. When a shared party ends, the bot posts a recap. To send someone the newest app, type `/link`.

## Set up the Discord bot

The bot needs the Firebase Blaze plan.

1. In the [Discord Developer Portal](https://discord.com/developers/applications), open the app, then **Bot**, and select **Reset Token**. Save the token as a Firebase secret. The command asks for it, so it never ends up in a file.

   ```powershell
   firebase functions:secrets:set DISCORD_BOT_TOKEN --project stremio-party-ba86f
   ```

2. Install, then deploy the functions and the join page.

   ```powershell
   npm ci --prefix functions
   ```

   ```powershell
   firebase deploy --only functions,hosting --project stremio-party-ba86f
   ```

   The first deploy in a project can fail for `followParty` while Google sets up permissions. Wait a few minutes and deploy again. If Firebase stops at a missing cleanup policy, the functions are live but the join page is not: run `firebase functions:artifacts:setpolicy`, or deploy with `--only hosting`.

3. Register the commands and the address Discord sends them to. Repeat this only when a command changes.

   ```powershell
   firebase functions:secrets:access DISCORD_BOT_TOKEN --project stremio-party-ba86f | node functions/register.js https://europe-central2-stremio-party-ba86f.cloudfunctions.net/discord
   ```

4. [Add the bot to a server](https://discord.com/oauth2/authorize?client_id=1585783839714967787&scope=bot+applications.commands&permissions=580542139485184), then type `/setup` in the channel for watch parties. Add your time zone there, such as `Europe/Warsaw`, to use `/schedule`. If the bot was added before `/poll` and `/schedule` existed, open the link again to give it the new permissions.

   People need the Discord permissions **Create Polls** and **Create Events** to see these two commands. Change that under **Server Settings**, **Integrations**.

For another Discord app or Firebase project, change `appId`, `publicKey`, `region`, and `joinPage` in `functions/constants.js`, `region` in `src/party/discord/model.ts`, and `DiscordClientId` in `desktop/DesktopSettings.cs`.

## Use a different Firebase project

Enable Anonymous Authentication and create the default Cloud Firestore database in your Firebase project. Save the Web app’s public Firebase configuration as `.stremio-party.firebase.local.json` in the checkout. Deploy the included rules to that project, then build and package the Windows app again. Everyone in the party uses the Firestore build configured for the same project. Schedule the switch once existing Realtime Database rooms have finished.

```powershell
firebase deploy --only firestore:rules --project YOUR_FIREBASE_PROJECT_ID
```

The Firebase configuration is built into the client. Use public Web configuration only. The app and rules enforce the 12-hour room lifetime. For a public deployment, use a trusted administrative job to recursively delete expired room documents and their `members` and `photos` subcollections, and `snow` in rooms from older versions.

Deploy the rules again whenever `firestore.rules` changes, before anyone uses the new ZIP. The older rules reject every play, pause, and seek from this version. The current rules still accept playback commands from the previous version, but its snow is no longer shared.

## Validate the party

Run the tests with the emulators running. The bot and photo tests also need `npm ci --prefix functions`.

```powershell
$env:PARTY_FIREBASE_EMULATOR = '1'
node --test tests/party-sync.test.mjs tests/party-photos.test.mjs tests/discord-bot.test.mjs tests/watch-stats.test.mjs
```
