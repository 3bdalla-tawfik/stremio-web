import assert from 'node:assert/strict';
import test from 'node:test';
import { STATS, addDays, addSample, mergeLogs, parseLog, partyStreak, summarizeDays, summarizeYear } from '../src/watchStats/model.ts';

const MINUTE = 60000;
const movie = (id) => ({ type: 'movie', id, videoId: id });
const episode = (videoId) => ({ type: 'series', id: 'tt9', videoId });
const watch = (log, day, minutes, media, party = null) => {
    const [year, month, date] = day.split('-').map(Number);
    return addSample(log, { at: new Date(year, month - 1, date, 20), ms: minutes * MINUTE, media, party });
};
const party = (code, people) => ({ code, people });

test('minutes split into together and alone, and titles count once', () => {
    let log = watch({}, '2026-12-01', 30, movie('tt1'), party('A', 3));
    log = watch(log, '2026-12-02', 40, movie('tt1'));
    log = watch(log, '2026-12-02', 20, episode('tt9:1:1'));
    log = watch(log, '2026-12-02', 5, movie('tt2'));
    // Waiting for others in a party of one is watching alone.
    log = watch(log, '2026-12-03', 15, null, party('B', 1));
    const year = summarizeYear(log, '2026');
    assert.deepEqual([year.partyMs, year.soloMs, year.movies, year.episodes, year.parties], [30 * MINUTE, 80 * MINUTE, 1, 1, 1]);
    const days = summarizeDays(log, '2026');
    assert.deepEqual([days['2026-12-01'].parties, days['2026-12-02'].movies, days['2026-12-02'].episodes], [1, 1, 1]);
    assert.equal(summarizeYear(log, '2025').partyMs, 0);
});

test('records name the largest, smallest, longest and shortest party', () => {
    let log = watch({}, '2026-03-01', 60, null, party('A', 2));
    log = watch(log, '2026-03-01', 60, null, party('A', 6));
    log = watch(log, '2026-03-02', 25, null, party('B', 3));
    log = watch(log, '2026-03-03', 2, null, party('C', 9));
    const { largest, smallest, longest, shortest, parties } = summarizeYear(log, '2026');
    assert.equal(parties, 2, 'a two-minute party does not count');
    assert.deepEqual([largest.people, smallest.people, longest.ms, shortest.ms], [6, 3, 120 * MINUTE, 25 * MINUTE]);
    assert.equal(summarizeYear({}, '2026').largest, null);
});

test('the streak counts party days in a row and survives until today is over', () => {
    let log = {};
    ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].forEach((day, index) => { log = watch(log, day, 10, null, party(`P${index}`, 2)); });
    log = watch(log, '2026-12-28', 90, null);
    assert.deepEqual(partyStreak(log, '2027-01-01'), { current: 4, best: 4, doneToday: true });
    assert.deepEqual(partyStreak(log, '2027-01-02'), { current: 4, best: 4, doneToday: false });
    assert.deepEqual(partyStreak(log, '2027-01-03'), { current: 0, best: 4, doneToday: false });
    assert.deepEqual(partyStreak({}, '2027-01-03'), { current: 0, best: 0, doneToday: false });
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test('logs of two PCs add up, and damaged entries are dropped', () => {
    const left = watch({}, '2026-05-02', 6, movie('tt1'), party('A', 2));
    const right = watch({}, '2026-05-02', 6, movie('tt1'), party('A', 4));
    const { movies, parties, longest, largest } = summarizeYear(mergeLogs(left, right), '2026');
    assert.deepEqual([movies, parties, longest.ms, largest.people], [1, 1, 12 * MINUTE, 4]);
    assert.deepEqual(mergeLogs({}, left), left);
    assert.deepEqual(parseLog(JSON.parse(JSON.stringify(left))), left);
    assert.deepEqual(parseLog({ 2026: { days: { bad: {}, '2026-05-02': { party: -1, solo: 0 } }, parties: { A: null } }, x: 1 }), { 2026: { days: {}, parties: {} } });
    assert.deepEqual(parseLog(null), {});
});

test('Firestore keeps stats behind an account key', { skip: process.env.PARTY_FIREBASE_EMULATOR !== '1' }, async () => {
    const { initializeApp, deleteApp } = await import('firebase/app');
    const { getAuth, connectAuthEmulator, signInAnonymously } = await import('firebase/auth');
    const {
        collection, connectFirestoreEmulator, deleteDoc, doc, getDocsFromServer, getFirestore, serverTimestamp, setDoc,
    } = await import('firebase/firestore');
    const { PARTY } = await import('../src/party/model.ts');
    const { host, authPort, firestorePort, projectId } = PARTY.emulator;
    const app = initializeApp({ projectId, apiKey: projectId }, 'watch-stats');
    try {
        const database = getFirestore(app);
        connectFirestoreEmulator(database, host, firestorePort);
        const devices = collection(database, STATS.root, 'a'.repeat(64), STATS.devices);
        const entry = doc(devices, '2026-ABCDEFGH');
        const stats = { log: '{}', at: serverTimestamp() };
        const denied = (operation) => assert.rejects(operation, { code: 'permission-denied' });
        await denied(setDoc(entry, stats));
        const auth = getAuth(app);
        connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
        await signInAnonymously(auth);
        await setDoc(entry, stats);
        assert.equal((await getDocsFromServer(devices)).size, 1);
        await denied(setDoc(doc(devices, 'other'), stats));
        await denied(setDoc(entry, { ...stats, log: 'a'.repeat(STATS.maxLogLength + 1) }));
        await denied(setDoc(entry, { ...stats, extra: true }));
        await denied(deleteDoc(entry));
        await denied(getDocsFromServer(collection(database, STATS.root)));
        await denied(getDocsFromServer(collection(database, STATS.root, 'short', STATS.devices)));
    } finally {
        await deleteApp(app);
    }
});
