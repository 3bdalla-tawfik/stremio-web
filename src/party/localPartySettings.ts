import { PARTY, REACTION, addRecentEmoji, parseRecentEmojis, validCode } from './model';
import { logPartyFailure } from './firebaseRoom';
import { BOT } from './discord/model';
import { PHOTO, validPhoto } from './photo';
import { VOICE, parseVoiceSettings, type VoiceSettings } from './voice/model';
import { OVERLAY, parseOverlaySettings, type OverlaySettings } from './voice/overlayModel';

export type RecentParty = { code: string; createdAt: number; unavailable: boolean };

function read(key: string) {
    try {
        return window.localStorage.getItem(key);
    } catch (failure) {
        logPartyFailure('read local party settings', failure);
        return null;
    }
}

function save(key: string, value: string) {
    try {
        window.localStorage.setItem(key, value);
        return true;
    } catch (failure) {
        logPartyFailure('save local party settings', failure);
        return false;
    }
}

export function getRecentParties(): RecentParty[] {
    try {
        const value: unknown = JSON.parse(read(PARTY.recentStorage) ?? '[]');
        if (!Array.isArray(value)) return [];
        return value.filter((entry) => entry && typeof entry.code === 'string' && validCode(entry.code) &&
            Number.isFinite(entry.createdAt) && typeof entry.unavailable === 'boolean').slice(0, PARTY.recentLimit);
    } catch (failure) {
        logPartyFailure('read recent parties', failure);
        return [];
    }
}

export function rememberParty(entry: RecentParty) {
    const recent = [entry, ...getRecentParties().filter(({ code }) => code !== entry.code)].slice(0, PARTY.recentLimit);
    save(PARTY.recentStorage, JSON.stringify(recent));
    return recent;
}

export function markPartyUnavailable(code: string) {
    const recent = getRecentParties().map((entry) => entry.code === code ? { ...entry, unavailable: true } : entry);
    save(PARTY.recentStorage, JSON.stringify(recent));
    return recent;
}

export function getPartyName() {
    return read(PARTY.nameStorage)?.slice(0, PARTY.maxNameLength) ?? '';
}

export function savePartyName(name: string) {
    save(PARTY.nameStorage, name);
}

const ON = '1';

// Whether this person asks everyone to be ready when they host. Off until they choose it.
export const getReadyChecks = () => read(PARTY.readyChecksStorage) === ON;

export function saveReadyChecks(enabled: boolean) {
    save(PARTY.readyChecksStorage, enabled ? ON : '');
}

// The person's photo for every party, or null.
export function getPartyPhoto() {
    const image = read(PHOTO.storage);
    return validPhoto(image) ? image : null;
}

// Returns whether the change will last.
export const savePartyPhoto = (image: string | null) => save(PHOTO.storage, image ?? '');

// The Discord server this app posts to, or null.
export const getDiscordServer = () => read(BOT.serverStorage)?.slice(0, BOT.maxServerLength) || null;

export function saveDiscordServer(server: string | null) {
    save(BOT.serverStorage, server ?? '');
}

function readJson(key: string): unknown {
    try {
        return JSON.parse(read(key) ?? 'null');
    } catch (failure) {
        logPartyFailure(`read ${key}`, failure);
        return null;
    }
}

export const getRecentEmojis = () => parseRecentEmojis(readJson(REACTION.recentStorage));

export function rememberEmoji(emoji: string) {
    const recent = addRecentEmoji(getRecentEmojis(), emoji);
    save(REACTION.recentStorage, JSON.stringify(recent));
    return recent;
}

export const getVoiceSettings =() => parseVoiceSettings(readJson(VOICE.storage));
export const getOverlaySettings = () => parseOverlaySettings(readJson(OVERLAY.storage));

export function saveOverlaySettings(settings: OverlaySettings) {
    save(OVERLAY.storage, JSON.stringify(settings));
}

export function saveVoiceSettings(settings: VoiceSettings) {
    save(VOICE.storage, JSON.stringify(settings));
}
