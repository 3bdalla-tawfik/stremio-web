const { randomInt } = require('node:crypto');
const { BOT, CINEMETA, PARTY, PLAYBACK } = require('./constants');

const partyCode = () => Array.from({ length: PARTY.codeLength }, () => PARTY.codeAlphabet[randomInt(PARTY.codeAlphabet.length)]).join('');

const validCode = (value) => typeof value === 'string' && value.length === PARTY.codeLength &&
    Array.from(value).every((character) => PARTY.codeAlphabet.includes(character));

const isOpen = (room, now) => room !== undefined && room.endedAt === null && now < room.createdAt.toMillis() + PARTY.maxAgeMs;

const pointAt = (playback, now) => now < playback.target.at ? playback.previous : playback.target;
const isPlaying = (playback) => playback.target.playing || playback.autoResume;

function positionAt(playback, now) {
    const point = pointAt(playback, now);
    return point.position + (point.playing ? Math.max(0, now - point.at) : 0);
}

// Names of the people whose app reported recently, the host first.
function watching(room, members, now) {
    return members
        .filter(({ uid, status, lastSeen }) => status === PARTY.active && lastSeen &&
            now - lastSeen.toMillis() < (uid === room.host ? PARTY.hostTimeoutMs : PARTY.guestTimeoutMs))
        .sort((left, right) => Number(right.uid === room.host) - Number(left.uid === room.host))
        .map(({ name }) => name);
}

// What happened between two versions of a room, or null when it is not worth remembering.
function describeChange(before, after) {
    const { playback, mediaRevision } = after;
    if (before.mediaRevision !== mediaRevision || before.playback.revision === playback.revision) return null;
    if (!Object.values(PLAYBACK).includes(playback.kind)) return null;
    return {
        id: `${mediaRevision}:${playback.revision}`,
        kind: playback.kind,
        by: playback.by ?? null,
        speaker: playback.talk?.speaker ?? null,
        // The host's PC resumes by itself after talk, so nobody in particular pressed play.
        afterTalk: playback.kind === PLAYBACK.play && (before.playback.kind === PLAYBACK.talk || before.playback.talk !== undefined),
        position: playback.target.position,
        at: playback.target.at,
    };
}

// Events can arrive twice or out of order.
function addToHistory(history, entry) {
    if (history.some(({ id }) => id === entry.id)) return history;
    return [...history, entry].sort((left, right) => left.at - right.at).slice(-BOT.historyLimit);
}

const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 ? value.trim().slice(0, limit) : null;

// Looks the title up instead of trusting the app, so nobody can post their own text or pictures through the bot.
async function findTitle(media, load = fetch) {
    const unknown = { name: media.type === 'movie' ? 'A movie' : 'An episode', poster: null, year: null };
    if (!media.id.startsWith('tt')) return unknown;
    try {
        const response = await load(`${CINEMETA}/${media.type}/${encodeURIComponent(media.id)}.json`, { signal: AbortSignal.timeout(BOT.requestTimeoutMs) });
        if (!response.ok) throw new Error(`Cinemeta answered ${response.status}`);
        const { meta } = await response.json();
        const name = text(meta?.name, 150);
        if (name === null) return unknown;
        const video = Array.isArray(meta.videos) ? meta.videos.find(({ id }) => id === media.videoId) : undefined;
        const episode = media.type === 'series' && Number.isInteger(video?.season) && Number.isInteger(video?.episode) ?
            ` · S${video.season} E${video.episode}` : '';
        const poster = text(meta.poster, 500);
        return {
            name: `${name}${episode}`,
            poster: poster?.startsWith('https://') ? poster : null,
            year: text(meta.releaseInfo, 20),
        };
    } catch (failure) {
        console.warn('Title lookup:', failure.message);
        return unknown;
    }
}

module.exports = { addToHistory, describeChange, findTitle, isOpen, isPlaying, partyCode, positionAt, validCode, watching };
