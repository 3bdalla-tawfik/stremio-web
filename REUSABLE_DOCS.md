# Reusable code

## Utilities

`useLiveRef` — `src/common/useLiveRef.js` — read fresh React state from long-lived callbacks — `useLiveRef(value)`

`pointAt`, `positionAt`, `nextPlayback` — `src/party/model.ts` — schedule a playback transition and compute the shared media position at a server time — `nextPlayback(playback, intent, now)`

`playbackReady`, `guestPlaybackAction` — `src/party/model.ts` — gate guest sync until the player is loaded and decide when to pause, play, or seek — `guestPlaybackAction(state, point, now, canSeek)`

`logPartyFailure` — `src/party/firebaseRoom.ts` — log Firebase error codes without invite codes or database paths — `logPartyFailure(operation, failure)`

`validReaction`, `REACTION` — `src/party/model.ts` — validate a single-emoji reaction and read reaction timing limits — `validReaction(value)`

`memberOnline`, `canControl` — `src/party/model.ts` — evaluate presence and per-member playback permissions — `canControl(isHost, permissions, intent)`

`getRecentParties`, `rememberParty` — `src/party/localPartySettings.ts` — read and update the five most recent device-local rooms — `rememberParty(entry)`

`preparePhoto`, `validPhoto` — `src/party/photo.ts` — shrink a picked image to a JPEG data URL that fits a Firestore document — `await preparePhoto(file)`

`noise` — `src/party/snow/model.ts` — integer hash that gives every client the same pseudo-random value from 0 to 1 — `noise(seed, step)`

`trackVoice`, `speakingFor`, `followConversation` — `src/party/voice/model.ts` — turn who-is-talking samples into talk duration and pause/resume decisions — `followConversation(conversation, playback, settings, now)`

`readVoiceStatus`, `connectDiscord` — `src/party/voice/voiceStatus.ts` — Discord connection and who is talking, from the Windows launcher, or null when unavailable — `await readVoiceStatus()`

`getVoiceSettings`, `saveVoiceSettings` — `src/party/localPartySettings.ts` — device-local Discord voice settings — `saveVoiceSettings(settings)`

## Services

`DiscordVoice` — `desktop/DiscordVoice.cs` — connect to the Discord desktop app and report who is talking — `new DiscordVoice().Read()`, `.Connect()`

`getRoomClient` — `src/party/firebaseRoom.ts` — initialize the party Firebase client and manage Firestore rooms, presence, member grants, and playback commands — `getRoomClient()`

`StaticAppServer` — `desktop/StaticAppServer.cs` — serve the bundled interface on loopback while the Windows shell runs — `StaticAppServer(appDirectory, address).Start()`

## Components and hooks

`VoiceControls` — `src/party/voice/VoiceControls.tsx` — Discord voice settings for the party dialog — `<VoiceControls settings state isHost onConnect onChange />`

`useDiscordConnection` — `src/party/voice/useDiscordConnection.ts` — follow and start the launcher's Discord connection — `useDiscordConnection(active)`
`useVoiceVolume` — `src/party/voice/useVoiceVolume.ts` — fade the player to a fraction of the chosen volume without moving the slider — `useVoiceVolume(video, target)`

`PartyButton` — `src/party/PartyButton.tsx` — Watch Party button for navigation bars — `<PartyButton onOpen? />`

`SnowLayer` — `src/party/snow/SnowLayer.tsx` — shared interactive snow over the player — `<SnowLayer trackRef controlsRef visible interactive onHold />`

`MemberAvatar`, `PhotoControls`, `PhotoViewer` — `src/party/MemberPhoto.tsx` — member photo, upload buttons, and enlarged view — `<PhotoViewer photo name onClose />`

`ReactionPicker` — `src/party/ReactionPicker.tsx` — party reaction button and emoji popover for the player control bar — `<ReactionPicker className iconClassName />`

`ReactionBursts` — `src/party/ReactionBursts.tsx` — full-screen falling-emoji bursts with sender toasts — `<ReactionBursts bursts onDone />`

`PartyProvider`, `useParty` — `src/party/PartyProvider.tsx` — frame-wide room session and Watch Party dialog — `useParty().open()`

`usePartyPlayback` — `src/party/usePartyPlayback.ts` — bind the shared room to an active Stremio player — `usePartyPlayback(video, media, focused)`
