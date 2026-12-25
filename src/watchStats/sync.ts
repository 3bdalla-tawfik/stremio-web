import { collection, doc, getDocsFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { getRoomClient } from 'stremio/party/firebaseRoom';
import { STATS, mergeLogs, parseYearLog, type WatchLog } from './model';
import { logStatsFailure, markUploaded, readUploads, saveOthers } from './storage';

// The same account finds its stats on any PC. The hash keeps the account ID itself out of the cloud.
async function accountKey(userId: string) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${STATS.root}:${userId}`));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readRemote(id: string, stored: unknown): WatchLog {
    if (typeof stored !== 'string') return {};
    try {
        return { [id.slice(0, 4)]: parseYearLog(JSON.parse(stored)) };
    } catch (failure) {
        logStatsFailure('read synced year', failure);
        return {};
    }
}

async function exchange(userId: string) {
    const client = getRoomClient();
    await client.identify();
    const devices = collection(client.database, STATS.root, await accountKey(userId), STATS.devices);
    const { device, uploads } = readUploads(userId);
    for (const { year, changedAt, log } of uploads) {
        // Text, because Firestore would index every field of a map.
        await setDoc(doc(devices, `${year}-${device}`), { log: JSON.stringify(log), at: serverTimestamp() });
        markUploaded(userId, year, changedAt);
    }
    const snapshot = await getDocsFromServer(devices);
    saveOthers(userId, snapshot.docs.filter(({ id }) => !id.endsWith(`-${device}`))
        .reduce<WatchLog>((merged, entry) => mergeLogs(merged, readRemote(entry.id, entry.data().log)), {}));
}

const running = new Set<string>();

// A failed sync loses nothing: the changes stay on this PC until the next one.
export async function syncWatchStats(userId: string) {
    if (running.has(userId)) return;
    running.add(userId);
    try {
        await exchange(userId);
    } catch (failure) {
        logStatsFailure('sync', failure);
    } finally {
        running.delete(userId);
    }
}
