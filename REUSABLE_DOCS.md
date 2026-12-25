# Reusable code

## Utilities

`useLiveRef` — `src/common/useLiveRef.js` — read fresh React state from long-lived callbacks — `useLiveRef(value)`

`pointAt`, `positionAt`, `nextPlayback` — `src/party/model.ts` — schedule a playback transition and compute the shared media position at a server time — `nextPlayback(playback, intent, now)`

`playbackReady`, `guestPlaybackAction` — `src/party/model.ts` — gate guest sync until the player is loaded and decide when to pause, play, or seek — `guestPlaybackAction(state, point, now, canSeek)`

`logPartyFailure` — `src/party/firebaseRoom.ts` — log Firebase error codes without invite codes or database paths — `logPartyFailure(operation, failure)`

`validReaction`, `REACTION` — `src/party/model.ts` — validate a single-emoji reaction and read reaction timing limits — `validReaction(value)`

`backgroundInterval` — `src/common/backgroundInterval.ts` — repeat a callback at full pace while the window is hidden — `const stop = backgroundInterval(callback, ms)`

`followVoice` — `src/party/voice/voiceFeed.ts` — follow who is talking on Discord with shared polling — `const stop = followVoice((status) => …)`

`playbackOn`, `pausedForTalk` — `src/party/model.ts` — whether shared playback runs or will resume, and whether talk paused it — `playbackOn(playback)`

`getPartyPhoto`, `savePartyPhoto`, `getOverlaySettings`, `saveOverlaySettings` — `src/party/localPartySettings.ts` — device-local profile photo and overlay settings — `savePartyPhoto(image)`

`hostOnline`, `guestOnline`, `canControl` — `src/party/model.ts` — evaluate presence and per-member playback permissions — `canControl(isHost, permissions, intent)`

`getRecentParties`, `rememberParty` — `src/party/localPartySettings.ts` — read and update the five most recent device-local rooms — `rememberParty(entry)`

`getRecentEmojis`, `rememberEmoji` — `src/party/localPartySettings.ts` — the last six reaction emojis used on this device — `rememberEmoji(emoji)`

`preparePhoto`, `shrinkPhoto`, `validPhoto` — `src/party/photo.ts` — shrink a picked image to a JPEG data URL of at most 500 KB, and make its small version — `await preparePhoto(file)`

`noise` — `src/party/snow/model.ts` — integer hash that gives the same input the same pseudo-random value from 0 to 1 — `noise(seed, step)`

`trackVoice`, `speakingFor`, `followConversation` — `src/party/voice/model.ts` — turn who-is-talking samples into talk duration and pause/resume decisions — `followConversation(conversation, playback, settings, now)`

`readVoiceStatus`, `connectDiscord` — `src/party/voice/voiceStatus.ts` — Discord connection and who is talking, from the Windows launcher, or null when unavailable — `await readVoiceStatus()`

`getVoiceSettings`, `saveVoiceSettings` — `src/party/localPartySettings.ts` — device-local Discord voice settings — `saveVoiceSettings(settings)`

`BotError`, `BOT_PROBLEM` — `src/party/discord/model.ts` — bot problems that the person can fix, with their texts — `failure instanceof BotError`

`getDiscordServer`, `saveDiscordServer` — `src/party/localPartySettings.ts` — name of the connected Discord server, or null — `saveDiscordServer(name)`

`isOpen`, `positionAt`, `watching`, `findTitle` — `functions/party.js` — read a room inside Firebase Functions and look up its title — `await findTitle(media)`

`inviteCard`, `partyCard`, `plain`, `say` — `functions/messages.js` — Discord messages without pings; `plain` disarms typed names — `say(text)`

`splitText`, `textDirection` — `src/party/text/model.ts` — split a text into animatable letters without breaking joined scripts, and find its direction — `splitText(text)`

`findRelease` — `functions/release.js` — the published Windows app, or null — `await findRelease()` returns `{ version, address }`

`cleanText`, `isInParty` — `functions/screenText.js` — clean text typed on Discord, and check that a Discord person's app is in a party — `await isInParty(database, guildId, userId, room)`

`openReadyCheck`, `needsReadyCheck`, `notReady`, `countdownAt` — `src/party/model.ts` — state of the ready check and countdown — `notReady(members, host, check, now)`

`canTakeOver`, `cutDifference`, `formatLength` — `src/party/model.ts` — whether the host is gone long enough, and how much two videos differ — `cutDifference(own, host, mediaRevision)`

`cleanScreenText`, `screenBusy` — `src/party/text/model.ts` — clean a typed text, and whether one is still showing — `screenBusy(last, now)`

`playChime` — `src/party/chime.ts` — short attention sound without an audio file — `playChime()`

`findUpdate` — `src/party/update/model.ts` — a newer published Windows app, or null — `await findUpdate(projectId, currentVersion, fetch)`

`snapPlace` — `src/party/voice/overlayModel.ts` — snap a dragged position to edges and the middle — `snapPlace({ x, y })`

`findTimeZone`, `readMoment`, `readOptions` — `functions/planning.js` — read typed time zones, dates, and command options — `readMoment(date, time, timeZone, now)`

`.party-switch()` — `src/party/styles.less` — Less mixin that draws a checkbox as a switch — `input { .party-switch(); }`

`dayKey`, `addDays`, `dateOf` — `src/watchStats/model.ts` — local calendar days as `YYYY-MM-DD` keys — `addDays(dayKey(new Date()), -1)`

`summarizeYear`, `summarizeDays`, `partyStreak` — `src/watchStats/model.ts` — watch totals, party records and streak from a watch log — `partyStreak(log, today)`

`useWatchLog` — `src/watchStats/useWatchLog.ts` — an account's watch history from all its PCs, kept current — `useWatchLog(userId)`

`formatDuration` — `src/routes/Calendar/WatchStats/format.ts` — milliseconds as `3h 10m` — `formatDuration(ms)`

`CountUp` — `src/routes/Calendar/WatchStats/CountUp.tsx` — number that runs up to its value — `<CountUp value={12} />`

## Services

`botClient`, `isFromDiscord` — `functions/discord.js` — call Discord as the bot and verify its signed requests — `botClient(token).sendMessage(channelId, message)`

`JoinLink` — `desktop/JoinLink.cs` — register and read `stremio-party://` links and hand them to the open app — `JoinLink.FindCode(arguments)`

`DiscordVoice` — `desktop/DiscordVoice.cs` — connect to the Discord desktop app and report who is talking — `new DiscordVoice().Read()`, `.Connect()`

`getRoomClient` — `src/party/firebaseRoom.ts` — initialize the party Firebase client and manage Firestore rooms, presence, member grants, and playback commands — `getRoomClient()`

`StaticAppServer` — `desktop/StaticAppServer.cs` — serve the bundled interface on loopback while the Windows shell runs — `StaticAppServer(appDirectory, address).Start()`

## Components and hooks

`VoiceControls` — `src/party/voice/VoiceControls.tsx` — volume and pause settings, inside `DiscordPanel` — `<VoiceControls settings isHost onChange />`
`DiscordPanel` — `src/party/voice/DiscordPanel.tsx` — Discord connection box around settings that need it — `<DiscordPanel state hint onConnect>…</DiscordPanel>`
`VoicePeople` — `src/party/voice/VoicePeople.tsx` — people in the call with a ring around whoever talks — `<VoicePeople people settings />`

`ServerPanel` — `src/party/discord/ServerPanel.tsx` — connect to a Discord server and share the party — `<ServerPanel server canShare shared disabled onConnect onShare />`
`useJoinLink` — `src/party/discord/useJoinLink.ts` — receive a party opened from a link, once — `useJoinLink((code) => …)`

`useDiscordConnection` — `src/party/voice/useDiscordConnection.ts` — follow and start the launcher's Discord connection — `useDiscordConnection(active)`
`useVoiceVolume` — `src/party/voice/useVoiceVolume.ts` — fade the player to a fraction of the chosen volume without moving the slider — `useVoiceVolume(video, target)`

`Tabs` — `src/party/Tabs.tsx` — keyboard-accessible tabs — `<Tabs label tabs={[{ name, label, content }]} selected onSelect />`
`Section` — `src/party/Section.tsx` — collapsible section with its value on the right — `<Section title value active open group>…</Section>`
`usePopover` — `src/party/usePopover.ts` — open state, outside click, and Esc for popovers in the control bar — `usePopover()`
`useOverlayDrag` — `src/party/voice/useOverlayDrag.ts` — drag a box inside its parent and report a relative place
`MemberList` — `src/party/MemberList.tsx` — members with grants, handover, and kick
`TextPicker` — `src/party/text/TextPicker.tsx` — control-bar button that sends a text over the movie — `<TextPicker className iconClassName />`
`UpdateNotice`, `DownloadLink` — `src/party/update/UpdateNotice.tsx` — offer a newer Windows app — `<UpdateNotice update />`

`PartyButton` — `src/party/PartyButton.tsx` — Watch Party button for navigation bars — `<PartyButton onOpen? />`

`SnowLayer` — `src/party/snow/SnowLayer.tsx` — local interactive snow over the player in winter — `<SnowLayer trackRef controlsRef visible interactive onHold />`

`MemberAvatar`, `PhotoControls`, `PhotoViewer` — `src/party/MemberPhoto.tsx` — member photo, upload buttons, and enlarged view — `<PhotoViewer photo name onClose />`

`CinematicText` — `src/party/text/CinematicText.tsx` — text from `/text` over the movie, with In and Out animations — `<CinematicText />`

`ReactionPicker` — `src/party/ReactionPicker.tsx` — party reaction button and emoji popover for the player control bar — `<ReactionPicker className iconClassName />`

`ReactionBursts` — `src/party/ReactionBursts.tsx` — full-screen falling-emoji bursts with sender toasts — `<ReactionBursts bursts onDone />`

`PartyProvider`, `useParty` — `src/party/PartyProvider.tsx` — frame-wide room session and Watch Party dialog — `useParty().open()`

`usePartyPlayback` — `src/party/usePartyPlayback.ts` — bind the shared room to an active Stremio player — `usePartyPlayback(video, media, focused)`
