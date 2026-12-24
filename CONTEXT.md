# Watch Party

The portable Windows package launches the installed Stremio v5 shell with this fork’s interface bundled on the same PC. Its launcher serves assets on loopback for as long as the shell is open and connects the interface to the installed streaming service on the same origin. Only browser requests are proxied: mpv's media range requests (no Fetch metadata headers) get a 307 redirect to the streaming service, so video bytes take the same direct path as official Stremio and a stalled connection cannot wedge mpv inside the proxy. The playback log in `%TEMP%\Stremio-Party-playback.log` records byte counts and whether an interrupted body was caused by the streaming service or by the player disconnecting. Party control lives in Stremio’s player, where the same integration can drive mpv on Windows or the HTML video player during browser development.

A host can create a room from Home or the player and share its eight-character code. A room can start before a title is selected. When the host opens a movie or selects an episode, guests are sent to its stream picker automatically. Each participant chooses a local stream for the same cut. Switching titles retains the room code, members, permissions, and prebuffer setting. Each title has a playback revision that prevents an earlier title's commands from changing the new one.

Participants choose their display names. The host can independently grant a guest Play / Pause and Seek, kick guests, and change the room’s prebuffer. Without Seek, a guest's seek bar still shows the current position and progress but has no thumb and ignores input. Shared playback uses timestamped anchors and seeks for drift correction. Guests load normally until the player reports its first frame. A host stall pauses the room until the host has buffered enough. Guest players use their own buffering and catch up once ready.

Cloud Firestore carries title identifiers, playback, membership, and presence. Source URLs stay in each player. Firestore rules enforce anonymous identity, membership, expiry, and per-member permissions. A kicked identity cannot rejoin. Presence heartbeats let guests pause after a missed host connection. Rooms expire after 12 hours, and hosts can end them sooner. The last five rooms are stored on the device for rejoining.

## Christmas snow

Snow falls and settles on the player's seek bar. Moving the cursor through it pushes it into piles. Pressing on settled snow and dragging scoops a snowball, which grows as it rolls along the bar. Balls can be picked up, dropped, stacked, or flicked upward at the screen, where they splat and melt. Two or three stacked balls become a snowman that strolls, waves, hops, and dances. Dragging its bottom ball moves the whole snowman, and flicking it throws every ball.

A mostly sideways flick tosses the ball along the bar instead. It flies in an arc, bounces off both ends, and rolls to a stop. If it hits a resting ball, that ball and everything stacked on it are knocked off, so aiming high takes only a snowman's head. The thrower's device works out the hit and shares the result, so everyone sees the same one.

Everyone in a party sees the same scene and can touch any ball. Falling flakes, snowman moves, throws, and drops are calculated from the shared party clock, so only actions are written: one document per snowball in `watchParties/{code}/snow` (16 reused slots) and one `drift` document whose columns merge. A held ball is sent about five times a second while it moves, with its holder's name shown above it on other screens. Throws play in full from the moment they arrive, so a slow connection delays them but does not cut them short. A holder that disappears drops the ball after 12 seconds. Positions are measured in thousandths of the seek bar's width, so screen sizes do not matter.

Snow belongs to the seek bar: when a person's controls hide, all snow hides on that person's screen only. The seek bar itself stays clickable because only the snow above it reacts. Outside a party the snow is local and is not saved. Whoever changes a ball signs it (`by`), even if someone else made it, because the Firestore rules reject any other signature. A rejected snow change is logged, returns to the shared state, and never interrupts the party.

## Member photos

Each member can share one photo from the party dialog. It replaces their initial, and anyone in the party can click it to enlarge it. The device shrinks and re-encodes the picture as JPEG, which also removes metadata such as location, and stores it in `watchParties/{code}/photos/{uid}`. Only its owner can change or remove it. Leaving the party removes it, and kicked members' photos are hidden.

## Discord voice

Two settings in the party dialog react to people talking on Discord. Both are off by default, stored on the device, and work only inside a party.

- **Lower my movie volume** is personal. The volume drops to a chosen percentage while others talk and fades back about a second after they stop. The person's own voice does not count. The volume slider keeps showing the volume they chose, and a muted player stays muted.
- **Pause the movie for everyone** is for the host, whose PC alone does the detecting so guests do not send duplicates. It pauses after 3, 5, or 10 seconds of talk, counting the host's own voice and ignoring gaps of up to a second. It resumes after 3 seconds of silence unless the host turns that off. It pauses once per conversation: when anyone presses play or pause, detection waits until the conversation ends. It is published as its own `talk` playback command, so everyone sees why the movie stopped and a manual pause is never resumed automatically.

Each person who uses a setting clicks **Connect Discord** once and approves it in Discord. Only the host has to connect for pausing. The Windows launcher then asks the Discord desktop app over its local pipe (RPC) who is talking in the current call. It receives no audio, and this never leaves the PC. The person's own voice is ignored while they are muted in Discord, nobody counts while they are deafened, and bots never count, so music, notifications, and ringtones have no effect. Browsers and Discord in a browser tab are not supported.

The Discord app is not approved for public use, so Discord limits it to 50 invited people. Its owner adds each friend under App Testers in the Discord Developer Portal. Sign-in uses PKCE, so no client secret ships. The refresh token is encrypted for the Windows user in `%LOCALAPPDATA%\Stremio Party\discord.bin`, and the launcher reconnects with it during a party.

Loudness detection was tried first and dropped: it could not see Discord's mute, Discord played the person's own microphone back in one of its audio sessions, and other sounds looked like talk.

## Reactions

In the player, party members can send a reaction from the smiley button next to the volume control: one of eight presets or any single emoji they type. Everyone else sees that emoji fall across the screen for a few seconds, with a toast naming the sender. The sender sees their own burst immediately. Each reaction is stored as `reaction: { emoji, at }` on the sender's own member document, so the existing members listener delivers it and nothing accumulates. Firestore rules allow only the member to set it, require a server timestamp, cap it at 16 characters with no letters, spaces, or angle brackets, and limit each member to one reaction per second. Reactions older than five seconds (seen when joining or reconnecting) are not replayed.
