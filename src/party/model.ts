import type { ScreenText } from './text/model';

export const PARTY = {
    root: 'watchParties',
    members: 'members',
    maxNameLength: 32,
    recentLimit: 5,
    recentStorage: 'watch-party.recent',
    nameStorage: 'watch-party.name',
    readyChecksStorage: 'watch-party.ready-checks',
    pickerStateKey: 'partyStreamPicker',
    // Every heartbeat is delivered to every member and counts toward the daily Firestore quota.
    // Playback depends on the host only, so guests report less often.
    hostHeartbeatMs: 15000,
    guestHeartbeatMs: 60000,
    // A guest that hears nothing for this long checks its own connection.
    quietMs: 18000,
    // Firestore rules repeat the host's limit.
    hostTimeoutMs: 35000,
    guestTimeoutMs: 150000,
    codeAlphabet: '23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
    codeLength: 8,
    maxRoomAge: 12 * 60 * 60 * 1000,
    defaultBufferSeconds: 2,
    bufferChoices: [1, 2, 3, 5, 10, 15],
    commandLeadMs: 750,
    // Lead of a start after a ready check. Everyone counts down 3, 2, 1 during it.
    countdownLeadMs: 3600,
    // Guests may take over once the host has been silent for this long. Firestore rules repeat it.
    takeOverMs: 60000,
    tickMs: 100,
    softDriftMs: 200,
    hardDriftMs: 1200,
    seekCooldownMs: 4000,
    emulator: { projectId: 'demo-stremio-party', host: '127.0.0.1', authPort: 9099, firestorePort: 8081, storagePort: 9199 },
} as const;

export const REACTION = {
    presets: ['😂', '😍', '😮', '😢', '👏', '🔥', '💀', '🎉'],
    // Firestore rules cap the stored string at this many characters.
    maxLength: 16,
    // Slightly above the 1 s rules limit so clock jitter never rejects a send.
    cooldownMs: 1200,
    // Older reactions seen on join or reconnect are not replayed.
    freshMs: 5000,
    // Burst lifetime: longest particle delay plus longest fall.
    durationMs: 3600,
    maxBursts: 4,
    recentLimit: 6,
    recentStorage: 'watch-party.recent-emojis',
} as const;

// Files of the same cut differ by a moment. Longer differences are another cut.
export const CUT = { toleranceMs: 3000 } as const;

export const MEMBER = { active: 'active', kicked: 'kicked' } as const;
export const PERMISSION = { playPause: 'playPause', seek: 'seek', text: 'text' } as const;
export type Permission = typeof PERMISSION[keyof typeof PERMISSION];
// Members from older versions have no text permission.
export type Permissions = { playPause: boolean; seek: boolean; text?: boolean };
export const NO_PERMISSIONS: Permissions = { playPause: false, seek: false, text: false };
export const COMMAND = { initial: 'initial', play: 'play', pause: 'pause', seek: 'seek', buffer: 'buffer', hold: 'hold', talk: 'talk' } as const;

export type Member = {
    status: typeof MEMBER[keyof typeof MEMBER];
    name: string;
    permissions: Permissions;
    lastSeen: number | null;
    reaction?: Reaction | null;
    // The ready check this member answered, by its `at`.
    ready?: number;
    // Length of the video this member opened, for one title of the room.
    video?: VideoLength;
};
export type VideoLength = { mediaRevision: number; duration: number };
// Asks everyone whether they are ready. It lasts until the next playback command.
export type ReadyCheck = { at: number; mediaRevision: number; revision: number };
export type Reaction = { emoji: string; at: number };
export const PARTY_CONFIGURATION_REQUIRED = 'Watch Party needs a Firebase project. See the Watch Party setup guide.';
export const STATUS = {
    loading: ['WATCH_PARTY_LOADING', 'Loading stream…'],
    syncing: ['WATCH_PARTY_SYNCING', 'Syncing playback…'],
    buffering: ['WATCH_PARTY_BUFFERING', 'Buffering…'],
    hostBuffering: ['WATCH_PARTY_HOST_BUFFERING', 'Waiting for host to buffer…'],
    reconnecting: ['WATCH_PARTY_RECONNECTING', 'Reconnecting to the party…'],
    waitingHost: ['WATCH_PARTY_WAITING_HOST', 'Waiting for the host…'],
    synced: ['WATCH_PARTY_SYNCED', 'In sync'],
    paused: ['WATCH_PARTY_PAUSED', 'Paused'],
    talking: ['WATCH_PARTY_TALKING', 'Paused: people are talking'],
    waitingReady: ['WATCH_PARTY_WAITING_READY', 'Waiting until everyone is ready…'],
} as const;
export type PartyStatus = typeof STATUS[keyof typeof STATUS];

export type Media = { type: 'movie' | 'series'; id: string; videoId: string };
export type PlaybackPoint = { position: number; playing: boolean; at: number };
export type PlaybackState = {
    loaded?: boolean;
    time: number | null;
    duration: number | null;
    paused: boolean | null;
    buffering: boolean | null;
};
export type Playback = {
    previous: PlaybackPoint;
    target: PlaybackPoint;
    revision: number;
    autoResume: boolean;
    kind: typeof COMMAND[keyof typeof COMMAND];
    // Who sent the command. Missing in rooms from older versions.
    by?: string;
    // Set while the movie is paused for talk.
    talk?: Talk;
};
// The speaker is empty when their name is unknown.
export type Talk = { speaker: string };
export type Room = {
    host: string;
    media: Media | null;
    mediaRevision: number;
    createdAt: number;
    endedAt: number | null;
    bufferSeconds: number;
    playback: Playback;
    // The last text shown over the movie.
    screenText?: ScreenText;
    readyCheck?: ReadyCheck | null;
    // When the current host took over. Missing while the first host leads.
    hostSince?: number | null;
};
export type PlaybackIntent =
    | { kind: 'play'; position: number; countdown?: boolean }
    | { kind: 'pause'; position: number }
    | { kind: 'talk'; position: number; speaker: string }
    | { kind: 'seek'; position: number }
    | { kind: 'buffer' | 'hold'; position: number };

export function partyCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(PARTY.codeLength));
    return Array.from(bytes, (byte) => PARTY.codeAlphabet[byte % PARTY.codeAlphabet.length]).join('');
}

export function normalizeCode(value: string) {
    return value.toUpperCase().replace(/[\s-]/g, '');
}

export function validCode(value: string) {
    return value.length === PARTY.codeLength && Array.from(value).every((character) => PARTY.codeAlphabet.includes(character));
}

export function sameMedia(left: Media | null, right: Media | null) {
    return left === right || (left !== null && right !== null &&
        left.type === right.type && left.id === right.id && left.videoId === right.videoId);
}

const seenWithin = (member: Member | undefined, now: number, limit: number) =>
    member !== undefined && member.lastSeen !== null && now - member.lastSeen < limit;

// A new host reported as a guest until now, so taking over counts as a sign of life.
export const hostOnline = (host: Member | undefined, now: number, hostSince?: number | null) =>
    seenWithin(host, now, PARTY.hostTimeoutMs) || (host !== undefined && typeof hostSince === 'number' && now - hostSince < PARTY.hostTimeoutMs);

// Whether the host has been silent for so long that a guest may take over.
export const canTakeOver = (host: Member | undefined, now: number, hostSince?: number | null) =>
    host !== undefined && host.lastSeen !== null && now - Math.max(host.lastSeen, hostSince ?? 0) > PARTY.takeOverMs;

export const guestOnline =(guest: Member | undefined, now: number) => seenWithin(guest, now, PARTY.guestTimeoutMs);

// Decides whether to report presence. Hosts are always due sooner than guests.
export function heartbeatDue(isHost: boolean, sinceSent: number, sinceHeard: number) {
    return isHost || sinceSent >= PARTY.guestHeartbeatMs - PARTY.hostHeartbeatMs / 2 || sinceHeard >= PARTY.quietMs;
}

export function canControl(isHost: boolean, permissions: Permissions | undefined, intent: PlaybackIntent) {
    if (isHost) return true;
    if (intent.kind === COMMAND.seek) return permissions?.seek === true;
    return (intent.kind === COMMAND.play || intent.kind === COMMAND.pause) && permissions?.playPause === true;
}

export function memberPlaybackIntent(playback: Playback, intent: PlaybackIntent, now: number): PlaybackIntent {
    if (intent.kind !== COMMAND.play && intent.kind !== COMMAND.pause) return intent;
    return { ...intent, position: positionAt(pointAt(playback, now), now) };
}

const PICTOGRAPHIC = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// Accept exactly one emoji, including ZWJ sequences, skin tones and flags.
export function validReaction(value: string) {
    if (value.length === 0 || Array.from(value).length > REACTION.maxLength) return false;
    const segments = Array.from(graphemes.segment(value));
    return segments.length === 1 && PICTOGRAPHIC.test(value);
}

export function parseRecentEmojis(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const emojis = value.filter((entry): entry is string => typeof entry === 'string' && validReaction(entry));
    return Array.from(new Set(emojis)).slice(0, REACTION.recentLimit);
}

// Newest first, each emoji once.
export const addRecentEmoji = (recent: string[], emoji: string) => parseRecentEmojis([emoji, ...recent]);

const MEDIA_ID =/^[A-Za-z0-9_.:-]{1,160}$/;

export function getPartyMedia(type: string | undefined, id: string | undefined, videoId: string | undefined): Media | null {
    if ((type !== 'movie' && type !== 'series') || !id || !videoId || !MEDIA_ID.test(id) || !MEDIA_ID.test(videoId)) return null;
    return { type, id, videoId };
}

export function pointAt(playback: Playback, now: number) {
    return now < playback.target.at ? playback.previous : playback.target;
}

export function positionAt(point: PlaybackPoint, now: number) {
    return point.position + (point.playing ? Math.max(0, now - point.at) : 0);
}

export function playbackReady(state: PlaybackState): state is PlaybackState & { loaded: true; time: number; duration: number; paused: boolean } {
    return state.loaded === true && state.time !== null && state.duration !== null && state.paused !== null;
}

export function guestPlaybackAction(state: PlaybackState, point: PlaybackPoint, now: number, canSeek: boolean): {
    status: PartyStatus;
    paused?: boolean;
    seekTo?: number;
} {
    if (!playbackReady(state)) return { status: STATUS.loading };
    const { time, duration, paused, buffering } = state;

    const position = Math.min(duration, positionAt(point, now));
    const playing = point.playing && position < duration;
    const shouldPause = !playing;
    const pauseChanged = paused === shouldPause ? undefined : shouldPause;

    // Keep a play request in place while the engine fills its own cache.
    if (playing && buffering) return { status: STATUS.buffering, paused: pauseChanged };

    const drift = Math.abs(position - time);
    const threshold = playing ? PARTY.hardDriftMs : PARTY.softDriftMs;
    const seekTo = canSeek && !buffering && drift > threshold ? position : undefined;
    return { status: seekTo !== undefined ? STATUS.syncing : playing ? STATUS.synced : STATUS.paused, paused: pauseChanged, seekTo };
}

export function initialPlayback(position: number, now: number): Playback {
    const point = { position: Math.max(0, Math.round(position)), playing: false, at: now };
    return { previous: point, target: point, revision: 0, autoResume: false, kind: COMMAND.initial };
}

export const playbackOn = (playback: Playback) => playback.target.playing || playback.autoResume;
export const pausedForTalk = (playback: Playback) => playback.kind === COMMAND.talk || playback.talk !== undefined;

// The talk a command leaves in place. Seeking during a talk pause must not stop it from resuming.
function talkAfter(playback: Playback, intent: PlaybackIntent): Talk | undefined {
    if (intent.kind === COMMAND.talk) return { speaker: Array.from(intent.speaker).slice(0, PARTY.maxNameLength).join('') };
    return intent.kind === COMMAND.seek ? playback.talk : undefined;
}

// The ready check in progress, or null once someone changed the playback or the title.
export function openReadyCheck({ readyCheck, mediaRevision, playback }: Room): ReadyCheck | null {
    return readyCheck && readyCheck.mediaRevision === mediaRevision && readyCheck.revision === playback.revision && !playbackOn(playback) ?
        readyCheck : null;
}

const onlineGuests = (members: Record<string, Member>, host: string, now: number) =>
    Object.entries(members).filter(([uid, member]) => uid !== host && member.status === MEMBER.active && guestOnline(member, now));

// Guests who still have to answer. Those who are offline do not hold up the movie.
export const notReady = (members: Record<string, Member>, host: string, check: ReadyCheck, now: number) =>
    onlineGuests(members, host, now).filter(([, member]) => member.ready !== check.at).map(([uid]) => uid);

// Only the first start of a title is worth asking about, and only when somebody else is there.
export const needsReadyCheck = ({ playback, host }: Room, members: Record<string, Member>, now: number) =>
    playback.kind === COMMAND.initial && onlineGuests(members, host, now).length > 0;

// Number to show before a start with a countdown, or null.
export function countdownAt({ kind, previous, target }: Playback, now: number) {
    if (kind !== COMMAND.play || target.at - previous.at <= PARTY.commandLeadMs || now >= target.at) return null;
    return Math.min(3, Math.ceil((target.at - now) / 1000));
}

// How much longer this video is than the host's, or null when they match or a length is unknown.
export function cutDifference(own: VideoLength | undefined, host: VideoLength | undefined, mediaRevision: number) {
    if (own?.mediaRevision !== mediaRevision || host?.mediaRevision !== mediaRevision) return null;
    const difference = own.duration - host.duration;
    return Math.abs(difference) > CUT.toleranceMs ? difference : null;
}

export function formatLength(milliseconds: number) {
    const seconds = Math.round(Math.abs(milliseconds) / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const NOTICE = { resumed: 'resumed', talkEnded: 'talkEnded' } as const;

// What to tell people when the movie starts again. Buffering and a new title are not news.
export function resumeNotice(previous: Playback, next: Playback) {
    if (playbackOn(previous) || !playbackOn(next) || previous.kind === COMMAND.initial || previous.kind === COMMAND.hold) return null;
    return pausedForTalk(previous) ? NOTICE.talkEnded : NOTICE.resumed;
}

function commandLead(intent: PlaybackIntent) {
    if (intent.kind === COMMAND.buffer || intent.kind === COMMAND.hold) return 0;
    return intent.kind === COMMAND.play && intent.countdown ? PARTY.countdownLeadMs : PARTY.commandLeadMs;
}

export function nextPlayback(playback: Playback, intent: PlaybackIntent, now: number, by?: string): Playback {
    const talk = talkAfter(playback, intent);
    const current = pointAt(playback, now);
    const previous = { ...current, at: now, position: positionAt(current, now) };
    const at = now + commandLead(intent);
    const position = (intent.kind === 'pause' || intent.kind === 'talk') && current.playing ? positionAt(current, at) : intent.position;
    return {
        previous,
        target: { at, position: Math.round(Math.max(0, position)), playing: intent.kind === 'play' },
        revision: playback.revision + 1,
        kind: intent.kind,
        autoResume: intent.kind === 'buffer' || (intent.kind === 'seek' && playbackOn(playback)),
        // Firestore rejects undefined fields.
        ...(by !== undefined && { by }),
        ...(talk !== undefined && { talk }),
    };
}
