export const PARTY = {
    root: 'watchParties',
    members: 'members',
    maxNameLength: 32,
    recentLimit: 5,
    recentStorage: 'watch-party.recent',
    nameStorage: 'watch-party.name',
    pickerStateKey: 'partyStreamPicker',
    heartbeatMs: 10000,
    presenceTimeoutMs: 35000,
    codeAlphabet: '23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
    codeLength: 8,
    maxRoomAge: 12 * 60 * 60 * 1000,
    defaultBufferSeconds: 2,
    bufferChoices: [1, 2, 3, 5, 10, 15],
    commandLeadMs: 750,
    tickMs: 100,
    softDriftMs: 200,
    hardDriftMs: 1200,
    seekCooldownMs: 4000,
    emulator: { projectId: 'demo-stremio-party', host: '127.0.0.1', authPort: 9099, firestorePort: 8081 },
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
} as const;

export const MEMBER = { active: 'active', kicked: 'kicked' } as const;
export const PERMISSION = { playPause: 'playPause', seek: 'seek' } as const;
export type Permission = typeof PERMISSION[keyof typeof PERMISSION];
export type Permissions = Record<Permission, boolean>;
export const NO_PERMISSIONS: Permissions = { playPause: false, seek: false };
export const COMMAND = { initial: 'initial', play: 'play', pause: 'pause', seek: 'seek', buffer: 'buffer', hold: 'hold', talk: 'talk' } as const;

export type Member = {
    status: typeof MEMBER[keyof typeof MEMBER];
    name: string;
    permissions: Permissions;
    lastSeen: number | null;
    reaction?: Reaction | null;
};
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
};
export type Room = {
    host: string;
    media: Media | null;
    mediaRevision: number;
    createdAt: number;
    endedAt: number | null;
    bufferSeconds: number;
    playback: Playback;
};
export type PlaybackIntent =
    | { kind: 'play' | 'pause' | 'talk'; position: number }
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

export function memberOnline(member: Member | undefined, now: number) {
    return member !== undefined && member.lastSeen !== null && now - member.lastSeen < PARTY.presenceTimeoutMs;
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

const MEDIA_ID = /^[A-Za-z0-9_.:-]{1,160}$/;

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

export function nextPlayback(playback: Playback, intent: PlaybackIntent, now: number): Playback {
    const current = pointAt(playback, now);
    const previous = { ...current, at: now, position: positionAt(current, now) };
    const at = intent.kind === 'buffer' || intent.kind === 'hold' ? now : now + PARTY.commandLeadMs;
    const position = (intent.kind === 'pause' || intent.kind === 'talk') && current.playing ? positionAt(current, at) : intent.position;
    return {
        previous,
        target: { at, position: Math.round(Math.max(0, position)), playing: intent.kind === 'play' },
        revision: playback.revision + 1,
        kind: intent.kind,
        autoResume: intent.kind === 'buffer' || (intent.kind === 'seek' && (playback.target.playing || playback.autoResume)),
    };
}
