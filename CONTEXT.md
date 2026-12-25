# Watch Party

The portable Windows package launches the installed Stremio v5 shell with this fork’s interface bundled on the same PC. Its launcher serves assets on loopback for as long as the shell is open and connects the interface to the installed streaming service on the same origin. Only browser requests are proxied: mpv's media range requests (no Fetch metadata headers) get a 307 redirect to the streaming service, so video bytes take the same direct path as official Stremio and a stalled connection cannot wedge mpv inside the proxy. The playback log in `%TEMP%\Stremio-Party-playback.log` records byte counts and whether an interrupted body was caused by the streaming service or by the player disconnecting. Party control lives in Stremio’s player, where the same integration can drive mpv on Windows or the HTML video player during browser development.

A host can create a room from Home or the player and share its eight-character code. A room can start before a title is selected. When the host opens a movie or selects an episode, guests are sent to its stream picker automatically. Each participant chooses a local stream for the same cut. Switching titles retains the room code, members, permissions, and prebuffer setting. Each title has a playback revision that prevents an earlier title's commands from changing the new one.

Participants choose their display names. The host can independently grant a guest Play / Pause, Seek, and Text, kick guests, and change the room’s prebuffer. Without Seek, a guest's seek bar still shows the current position and progress but has no thumb and ignores input. Shared playback uses timestamped anchors and seeks for drift correction. Guests load normally until the player reports its first frame. A host stall pauses the room until the host has buffered enough. Guest players use their own buffering and catch up once ready.

Cloud Firestore carries title identifiers, playback, membership, and presence. Source URLs stay in each player. Firestore rules enforce anonymous identity, membership, expiry, and per-member permissions. A kicked identity cannot rejoin. Presence heartbeats let guests pause after a missed host connection. Rooms expire after 12 hours, and hosts can end them sooner. The last five rooms are stored on the device for rejoining.

The dialog is compact: the code and status stay on top, **Party**, **Discord**, and **Me** are tabs, and the main actions stay at the bottom.

## Ready check and countdown

The host can turn on **Ready check** (off by default, stored on the host's PC). The first play of each title then asks every online guest whether they are ready. When all are, everyone sees 3, 2, 1 and the movie starts together. The host can start without waiting. Later plays, and parties without online guests, start at once. A check belongs to one title and playback revision, so an old answer never counts for a new one.

## Changing the host

The host can hand the party to any member. If the host has been silent for a minute, any guest can take over; Firestore rules check the same minute with server time. The new host gets a sound and a popup, because the role comes with new controls, and everyone else gets a toast. Handing over does not stop the movie or move anyone out of the player. Taking over leaves the movie paused where everyone stopped, 35 seconds after the old host's last report. A host who comes back is a guest.

## Different cuts

Each player reports the length of its video. A guest whose video is clearly longer or shorter than the host's gets a warning, because the same moment would show different scenes. It is only a warning: lengths can differ by credits alone.

## App updates

The published ZIP is in Firebase Storage, and its version travels as metadata of that file, so the two cannot disagree. The Windows app checks it and offers the download when it is newer than `desktop/version.txt` was at build time. It does not install anything by itself. Anyone can read the ZIP, and no app can change it.

## Christmas snow

Snow falls and settles on the player's seek bar. Moving the cursor through it pushes it into piles. Pressing on settled snow and dragging scoops a snowball, which grows as it rolls along the bar. Balls can be picked up, dropped, stacked, or flicked upward at the screen, where they splat and melt. Two or three stacked balls become a snowman that strolls, waves, hops, and dances. Dragging its bottom ball moves the whole snowman, and flicking it throws every ball.

A mostly sideways flick tosses the ball along the bar instead. It flies in an arc, bounces off both ends, and rolls to a stop. If it hits a resting ball, that ball and everything stacked on it are knocked off, so aiming high takes only a snowman's head.

Snow appears by itself from December to February, by the PC's date. It is local: each person has their own snow, also in a party, and it is not saved. It was shared at first, but every move counted as a Firestore read for every member and used up the daily quota.

Snow belongs to the seek bar: when the controls hide, all snow hides. The seek bar itself stays clickable because only the snow above it reacts.

## Presence and Firestore quota

Every member's heartbeat is delivered to every member, so reads grow with the square of the party size. The host reports every 15 seconds, because guests pause when the host is silent for 35 seconds. Guests report every 60 seconds and show as offline after 150 seconds. Any heartbeat that arrives proves the connection works. A guest that hears nothing for 18 seconds checks its own connection.

Browsers slow the timers of a hidden window to as little as once a minute, which would make the host look offline. Presence, playback sync, and voice polling therefore run on worker timers.

## Pausing and clicks

Each playback command records who sent it (`by`). While the movie is paused, everyone sees who paused it or who is talking, and a toast says when it starts again. A pause for talk keeps its `talk` field when someone seeks, so it still resumes by itself.

A click on the video waits 500 ms (the Windows double-click time) before it plays or pauses, so a double-click only toggles fullscreen. A click that brings the window back to the front does not play or pause.

## Profile and member photos

A person sets their name and photo once in the party dialog, with or without a party. Both are stored on the device and used in every party they create or join.

The photo replaces their initial, and anyone in the party can click it to enlarge it. The device shrinks and re-encodes the picture as JPEG, which also removes metadata such as location. Only its owner can change or remove it. Leaving the party removes the shared copy but keeps the one on the device. Kicked members' photos are hidden.

In a party, the photo is two JPEG files in Firebase Storage: a small one for the member list and a large one that loads when someone opens it. Each may be up to 500 KB. The app shrinks the picture to fit, Storage rules refuse larger uploads, and the `sharePhoto` function checks size, type, and membership again. Only then does the function write the links to `watchParties/{code}/photos/{uid}`, so the party never sees an unchecked photo. A link works for anyone who has it, but Firestore shows it only to the party, and it changes each time the photo is shared. Files are deleted a day after upload, which is longer than any party lasts. The copy on the device stays a data URL in local storage.

## Discord voice

Two party settings react to people talking on Discord. Both are off by default, stored on the device, and work only inside a party.

- **Lower my movie volume** is personal. The volume drops to a chosen percentage while others talk and fades back about a second after they stop. The person's own voice does not count. The volume slider keeps showing the volume they chose, and a muted player stays muted.
- **Pause the movie for everyone** is for the host, whose PC alone does the detecting so guests do not send duplicates. It pauses after 3, 5, or 10 seconds of talk, counting the host's own voice and ignoring gaps of up to a second. It resumes after 3 seconds of silence unless the host turns that off. It pauses once per conversation: when anyone presses play or pause, detection waits until the conversation ends. It is published as its own `talk` playback command, so everyone sees why the movie stopped and a manual pause is never resumed automatically.

The **talking overlay** shows the people in the person's Discord call over the movie, with a green ring around whoever talks. It works in and outside a party, is on by default, and appears once Discord is connected. Each person chooses its look, size, opacity, position, whether it lists everyone or only people talking, and how long after silence it hides. It can also be dragged while the player's controls are visible. Names and picture identifiers come from the launcher, and pictures load from Discord's image server. Nothing goes through Firestore, except the name of whoever is talking when the host's PC pauses the movie.

Each person who uses a setting clicks **Connect Discord** once and approves it in Discord. Only the host has to connect for pausing. The Windows launcher then asks the Discord desktop app over its local pipe (RPC) who is talking in the current call. It receives no audio. The person's own voice is ignored while they are muted in Discord, nobody counts while they are deafened, and bots never count, so music, notifications, and ringtones have no effect. Browsers and Discord in a browser tab are not supported.

The Discord app is not approved for public use, so Discord limits it to 50 invited people. Its owner adds each friend under App Testers in the Discord Developer Portal. Sign-in uses PKCE, so no client secret ships. The refresh token is encrypted for the Windows user in `%LOCALAPPDATA%\Stremio Party\discord.bin`, and the launcher reconnects with it during a party.

Loudness detection was tried first and dropped: it could not see Discord's mute, Discord played the person's own microphone back in one of its audio sessions, and other sounds looked like talk.

## Discord bot

The bot posts watch parties in a Discord server and answers commands. It runs on Firebase Functions, so it works while every PC is off. It has no permanent connection to Discord, so Discord may show it as offline.

- `/setup` (server managers) makes the current channel the place for watch parties.
- `/connect` gives a code that works once, for ten minutes. Entering it in **Watch Party** ties that app's anonymous identity to the server and to the person's Discord account, so strangers cannot post there. A person who has left the server loses the connection the next time they share.
- **Share to Discord**, on a title page or in the dialog, posts the open title. It creates a party first when there is none. The bot reads the title from the room and looks up its name and poster at Cinemeta, so nobody can post their own text through it.
- `/party` shows the party shared last in that server: position, who is watching, and the last change. `/history` lists who played, paused, or skipped. A resume after talk names nobody, because the host's PC does it.
- `/text` shows a text over the movie, for fun moments in everyone's player. It takes up to 80 characters, one of six styles (title by default), and 3, 4, or 5 seconds (4 by default). It animates in and out, with the sender's Discord name below. Only people whose connected app is in the party can use it, so strangers in the server cannot. One text shows at a time, and the answer is private. A server's own emojis appear as their names.
- `/link` answers in the channel with the newest published Windows app. It reads the version from Firebase Storage each time, so a release needs no bot change.
- `/poll` posts a Discord poll with two to five movies. `/schedule` plans a movie night as a Discord event, so Discord handles reminders. Dates and times use the server's time zone, set with `/setup`, because Discord does not tell bots the time zone of a person. Both need the same Discord permission as doing it by hand.
- When a shared party ends, the bot posts a recap: titles, time played, people, who paused most, and the top reaction. Parties that played less than a minute get none. A party that expires instead of being ended gets none either, because nothing changes in its room. People who left before the end are not listed, and neither are their reactions.
- The posted message follows the host to a new title and loses its button when the party ends. A party that runs out after 12 hours keeps its button, and joining then says it is unavailable.

**Watch together** on that message opens a small web page, because Discord buttons only accept web links. The page opens `stremio-party://join/CODE`. The launcher registers that link for the Windows user each time it starts, so the app must have been opened once, and again after its folder moves. If the app is already open, the second launch hands the code over and ends. The app then joins by itself, using the saved name and photo. Someone already in another party stays there and is told to leave it first.

The bot writes a text to the room as `screenText`, which every player already follows, so it costs no extra subscription. The host, and each guest the host allows with **Text**, can send the same texts from the player. Firestore rules then require the sender's own party name and one text at a time. A player ignores texts older than ten seconds, so joining does not replay them. Words in joined scripts such as Arabic move as a whole, because splitting them would break their letters.

Only the functions can read or write the bot's Firestore collections. Each room change starts a function; it stops at once for ordinary buffering, and after one read for parties that nobody shared. Heartbeats do not start it.

## Watch stats on the calendar

The calendar shows what the signed-in person watched, to encourage watching together. Stremio keeps no daily history, so counting starts with the first version that has this feature.

- Only real playback counts: nothing is added while the video is paused, loading, or buffering. Time counts as **together** when at least two people are online in the party, and as **alone** otherwise.
- A title, a party, and a streak day each count after 10 minutes. A movie watched over several evenings is one movie of the year. A party that runs past midnight stays on the day it started, but its minutes belong to the day they were watched.
- The **party streak** is the number of days in a row with a party. Today does not break it until it is over.
- The size of a party is the most people who were online at once. **Your year** shows the largest, smallest, longest, and shortest party, minutes together and alone, movies, episodes, and a square for every day.

History is saved on the PC every ten seconds while watching. It syncs with Firestore when the app opens, every hour, and when it closes. Closing can cut the last sync off; the changes then wait on the PC for the next opening. Each PC writes only its own document per year and adds up the others, so two PCs never overwrite each other.

The documents sit under a hash of the Stremio account ID, so stats return after a reinstall by signing in to Stremio. Firebase cannot check Stremio logins: whoever knows an account's ID could read or change its stats. Nobody can list the keys.

## Reactions

In the player, party members can send a reaction from the smiley button next to the volume control: one of eight presets or any single emoji they type. The picker's top row holds the last six emojis they used, saved on the device; emojis already in the row keep their place until the picker reopens. Everyone else sees that emoji fall across the screen for a few seconds, with a toast naming the sender. The sender sees their own burst immediately. Each reaction is stored as `reaction: { emoji, at }` on the sender's own member document, so the existing members listener delivers it and nothing accumulates. Firestore rules allow only the member to set it, require a server timestamp, cap it at 16 characters with no letters, spaces, or angle brackets, and limit each member to one reaction per second. Reactions older than five seconds (seen when joining or reconnecting) are not replayed.
