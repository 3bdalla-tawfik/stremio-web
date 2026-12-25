// Path and field names must match desktop/DesktopSettings.cs.
export const VOICE = {
    path: '/stremio-party/voice',
    storage: 'watch-party.voice',
    pollMs: 200,
    // How often the party dialog checks the Discord connection.
    statusMs: 1000,
    // Wait before asking again after the launcher did not answer.
    retryMs: 5000,
    // Shorter sounds are mostly coughs and clicks.
    attackMs: 300,
    // A pause between words does not interrupt someone who is talking.
    wordGapMs: 1000,
    // The conversation is over after this much silence.
    silenceMs: 3000,
    fadeTickMs: 50,
    fadeDownMs: 200,
    fadeUpMs: 1000,
    volumeChoices: [10, 20, 30, 40, 50, 60, 70, 80],
    pauseChoices: [3, 5, 10],
} as const;

// The launcher's Discord connection. Must match DiscordState in desktop/DiscordVoice.cs.
export const VOICE_STATE = {
    disconnected: 'disconnected',
    connecting: 'connecting',
    authorizing: 'authorizing',
    connected: 'connected',
    // Discord is not running.
    closed: 'closed',
    refused: 'refused',
    failed: 'failed',
} as const;
export type VoiceState = typeof VOICE_STATE[keyof typeof VOICE_STATE];

export type VoiceSettings = {
    lowerVolume: boolean;
    // Percentage of the person's own volume that is left while someone talks.
    volume: number;
    pause: boolean;
    pauseAfterSeconds: number;
    resume: boolean;
};
// Someone in the current call. The avatar is Discord's image hash, if they have one.
export type VoicePerson = { id: string; name: string; avatar: string | null; speaking: boolean };
export type VoiceStatus = { state: VoiceState; others: boolean; self: boolean; people: VoicePerson[] };
export type VoiceTrack = { startedAt: number; lastAt: number };
export type Conversation = { track: VoiceTrack; handled: boolean };
export type TalkAction = 'pause' | 'resume' | null;

export const DEFAULT_VOICE: VoiceSettings = {
    lowerVolume: false, volume: 30, pause: false, pauseAfterSeconds: 5, resume: true,
};

const choice = (choices: readonly number[], value: unknown, fallback: number) =>
    typeof value === 'number' && choices.includes(value) ? value : fallback;
const flag = (value: unknown, fallback: boolean) => typeof value === 'boolean' ? value : fallback;
const isState = (value: unknown): value is VoiceState => Object.values<unknown>(VOICE_STATE).includes(value);

export function parseVoiceSettings(value: unknown): VoiceSettings {
    const stored = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof VoiceSettings, unknown>>;
    return {
        lowerVolume: flag(stored.lowerVolume, DEFAULT_VOICE.lowerVolume),
        volume: choice(VOICE.volumeChoices, stored.volume, DEFAULT_VOICE.volume),
        pause: flag(stored.pause, DEFAULT_VOICE.pause),
        pauseAfterSeconds: choice(VOICE.pauseChoices, stored.pauseAfterSeconds, DEFAULT_VOICE.pauseAfterSeconds),
        resume: flag(stored.resume, DEFAULT_VOICE.resume),
    };
}

const DISCORD_ID = /^\d{1,20}$/;
const AVATAR_HASH = /^(a_)?[0-9a-f]{32}$/;

function parsePerson(value: unknown): VoicePerson[] {
    if (typeof value !== 'object' || value === null) return [];
    const { id, name, avatar, speaking } = value as Record<keyof VoicePerson, unknown>;
    if (typeof id !== 'string' || !DISCORD_ID.test(id) || typeof name !== 'string') return [];
    return [{ id, name, avatar: typeof avatar === 'string' && AVATAR_HASH.test(avatar) ? avatar : null, speaking: speaking === true }];
}

export function parseVoiceStatus(value: unknown): VoiceStatus | null {
    if (typeof value !== 'object' || value === null) return null;
    const { state, others, self, people } = value as Record<keyof VoiceStatus, unknown>;
    if (!isState(state) || typeof others !== 'boolean' || typeof self !== 'boolean') return null;
    return { state, others, self, people: Array.isArray(people) ? people.flatMap(parsePerson) : [] };
}

export const newTrack = (now: number): VoiceTrack => ({ startedAt: now, lastAt: now });

export function trackVoice(track: VoiceTrack, heard: boolean, now: number): VoiceTrack {
    if (!heard) return track;
    return { startedAt: now - track.lastAt > VOICE.wordGapMs ? now : track.startedAt, lastAt: now };
}

export function speakingFor(track: VoiceTrack, now: number) {
    return now - track.lastAt > VOICE.wordGapMs ? 0 : track.lastAt - track.startedAt;
}

// Pause at most once per conversation, and leave the movie alone once someone has pressed play or pause in it.
export function followConversation(
    { track, handled }: Conversation,
    playback: { playing: boolean; pausedForTalk: boolean },
    settings: Pick<VoiceSettings, 'pauseAfterSeconds' | 'resume'>,
    now: number,
): { conversation: Conversation; action: TalkAction } {
    const quiet = now - track.lastAt >= VOICE.silenceMs;
    if (quiet) {
        return { conversation: { track, handled: false }, action: playback.pausedForTalk && settings.resume ? 'resume' : null };
    }
    const takenOver = handled || (!playback.playing && !playback.pausedForTalk);
    const pause = playback.playing && !takenOver && speakingFor(track, now) >= settings.pauseAfterSeconds * 1000;
    return { conversation: { track, handled: takenOver }, action: pause ? 'pause' : null };
}

// Lower quickly so the first words are heard, then return gently.
export function fadeVolume(factor: number, target: number) {
    return factor > target ?
        Math.max(target, factor - VOICE.fadeTickMs / VOICE.fadeDownMs) :
        Math.min(target, factor + VOICE.fadeTickMs / VOICE.fadeUpMs);
}
