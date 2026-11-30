# Reusable code

## Utilities

`useLiveRef` — `src/common/useLiveRef.js` — read fresh React state from long-lived callbacks — `useLiveRef(value)`

`pointAt`, `positionAt`, `nextPlayback` — `src/party/model.ts` — schedule a playback transition and compute the shared media position at a server time — `nextPlayback(playback, intent, now)`

`playbackReady`, `guestPlaybackAction` — `src/party/model.ts` — gate guest sync until the player is loaded and decide when to pause, play, or seek — `guestPlaybackAction(state, point, now, canSeek)`

`logPartyFailure` — `src/party/firebaseRoom.ts` — log Firebase error codes without invite codes or database paths — `logPartyFailure(operation, failure)`

`validReaction`, `REACTION` — `src/party/model.ts` — validate a single-emoji reaction and read reaction timing limits — `validReaction(value)`

`memberOnline`, `canControl` — `src/party/model.ts` — evaluate presence and per-member playback permissions — `canControl(isHost, permissions, intent)`

`getRecentParties`, `rememberParty` — `src/party/localPartySettings.ts` — read and update the five most recent device-local rooms — `rememberParty(entry)`

## Services

`getRoomClient` — `src/party/firebaseRoom.ts` — initialize the party Firebase client and manage Firestore rooms, presence, member grants, and playback commands — `getRoomClient()`

`StaticAppServer` — `desktop/StaticAppServer.cs` — serve the bundled interface on loopback while the Windows shell runs — `StaticAppServer(appDirectory, address).Start()`

## Components and hooks

`ReactionPicker` — `src/party/ReactionPicker.tsx` — party reaction button and emoji popover for the player control bar — `<ReactionPicker className iconClassName />`

`ReactionBursts` — `src/party/ReactionBursts.tsx` — full-screen falling-emoji bursts with sender toasts — `<ReactionBursts bursts onDone />`

`PartyProvider`, `useParty` — `src/party/PartyProvider.tsx` — frame-wide room session and Watch Party dialog — `useParty().open()`

`usePartyPlayback` — `src/party/usePartyPlayback.ts` — bind the shared room to an active Stremio player — `usePartyPlayback(video, media, focused)`
