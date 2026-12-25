import { partyCode } from 'stremio/party/model';
import { STATS, addSample, dayKey, mergeLogs, parseLog, yearOf, type Sample, type WatchLog } from './model';

// One entry per Stremio account on this PC.
type StoredStats = {
    // Identifies this PC, so two PCs never overwrite each other.
    device: string;
    own: WatchLog;
    // What the account's other PCs recorded, as of the last sync.
    others: WatchLog;
    // Years with changes that are not in the cloud yet, and when they last changed.
    pending: Record<string, number>;
};

const listeners = new Set<() => void>();

export function onStatsChange(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function logStatsFailure(operation: string, failure: unknown) {
    console.error(`Watch stats ${operation}:`, failure instanceof Error ? failure.message : 'Unknown error');
}

function readStats(userId: string): StoredStats {
    const empty = { device: partyCode(), own: {}, others: {}, pending: {} };
    try {
        const stored = JSON.parse(window.localStorage.getItem(STATS.storagePrefix + userId) ?? 'null');
        if (stored === null || typeof stored.device !== 'string') return empty;
        return { device: stored.device, own: parseLog(stored.own), others: parseLog(stored.others), pending: { ...stored.pending } };
    } catch (failure) {
        logStatsFailure('read', failure);
        return empty;
    }
}

function saveStats(userId: string, stats: StoredStats) {
    try {
        window.localStorage.setItem(STATS.storagePrefix + userId, JSON.stringify(stats));
    } catch (failure) {
        logStatsFailure('save', failure);
    }
    listeners.forEach((listener) => listener());
}

export function recordSample(userId: string, sample: Sample) {
    const stats = readStats(userId);
    saveStats(userId, {
        ...stats,
        own: addSample(stats.own, sample),
        pending: { ...stats.pending, [yearOf(dayKey(sample.at))]: sample.at.getTime() },
    });
}

export function readWatchLog(userId: string) {
    const { own, others } = readStats(userId);
    return mergeLogs(own, others);
}

export function readUploads(userId: string) {
    const { device, own, pending } = readStats(userId);
    const uploads = Object.entries(pending).filter(([year]) => own[year] !== undefined)
        .map(([year, changedAt]) => ({ year, changedAt, log: own[year] }));
    return { device, uploads };
}

// Watching may go on during an upload, so a newer change stays pending.
export function markUploaded(userId: string, year: string, changedAt: number) {
    const stats = readStats(userId);
    if (stats.pending[year] !== changedAt) return;
    saveStats(userId, { ...stats, pending: Object.fromEntries(Object.entries(stats.pending).filter(([entry]) => entry !== year)) });
}

export function saveOthers(userId: string, others: WatchLog) {
    saveStats(userId, { ...readStats(userId), others });
}
