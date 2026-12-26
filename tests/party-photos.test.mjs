import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { MEMBER, PARTY, partyCode } from '../src/party/model.ts';
import { PHOTO, readSharedPhoto, validPhoto } from '../src/party/photo.ts';

// The functions live in stream-x, next to this project.
const load = createRequire(new URL('../../stream-x/functions/index.js', import.meta.url));
const constants = load('./constants');
const { PROBLEM } = constants;

const dataUrl = (bytes) => PHOTO.prefix + Buffer.alloc(bytes, 1).toString('base64');

test('the app, the function and the rules share one 500 KB limit', () => {
    assert.equal(PHOTO.maxBytes, 500 * 1024);
    ['collection', 'folder', 'files', 'type', 'maxBytes'].forEach((key) => assert.deepEqual(constants.PHOTO[key], PHOTO[key], key));
    assert.match(readFileSync(new URL('../storage.rules', import.meta.url), 'utf8'), /request\.resource\.size <= 500 \* 1024/);
});

test('the app refuses photos above the limit, to the byte', () => {
    [0, 1, 2].forEach((less) => assert.equal(validPhoto(dataUrl(PHOTO.maxBytes - less)), true));
    [1, 2, 3].forEach((more) => assert.equal(validPhoto(dataUrl(PHOTO.maxBytes + more)), false));
    assert.equal(validPhoto('data:image/png;base64,AAAA'), false);
    assert.equal(validPhoto(null), false);
});

test('photos from older versions are ignored', () => {
    assert.equal(readSharedPhoto({ image: dataUrl(10) }), null);
    assert.deepEqual(readSharedPhoto({ small: 's', large: 'l', at: 1 }), { small: 's', large: 'l' });
});

test('members share photos through Firebase Storage, and the function refuses bad files', {
    skip: process.env.PARTY_FIREBASE_EMULATOR !== '1' && 'needs the Firebase emulators',
}, async () => {
    const { host, projectId, authPort, firestorePort, storagePort } = PARTY.emulator;
    process.env.FIRESTORE_EMULATOR_HOST ??= `${host}:${firestorePort}`;
    process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= `${host}:${storagePort}`;
    const bucketName = `${projectId}.firebasestorage.app`;

    const client = { ...await import('firebase/app'), ...await import('firebase/auth'), ...await import('firebase/storage') };
    const admin = { ...load('firebase-admin/app'), ...load('firebase-admin/firestore'), ...load('firebase-admin/storage') };
    const { sharePhoto } = load('./photos');

    const app = client.initializeApp({ projectId, apiKey: projectId }, 'photo-client');
    const server = admin.initializeApp({ projectId, storageBucket: bucketName }, 'photo-server');
    const auth = client.getAuth(app);
    client.connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
    const storage = client.getStorage(app, `gs://${bucketName}`);
    client.connectStorageEmulator(storage, host, storagePort);
    const database = admin.getFirestore(server);
    const bucket = admin.getStorage(server).bucket();

    const code = partyCode();
    const room = database.collection(PARTY.root).doc(code);
    const now = Date.now();
    const { small, large } = PHOTO.files;
    try {
        const { uid } = (await client.signInAnonymously(auth)).user;
        const path = (name, owner = uid) => `${PHOTO.folder}/${code}/${owner}/${name}`;
        const upload = (name, bytes, { owner, type = PHOTO.type } = {}) =>
            client.uploadBytes(client.ref(storage, path(name, owner)), new Uint8Array(bytes).fill(1), { contentType: type });
        const denied = (operation) => assert.rejects(operation, { code: 'storage/unauthorized' });
        const refused = (reason) => assert.rejects(sharePhoto(database, bucket, uid, code, now), (failure) => failure.reason === reason);
        const exists = async (name) => (await bucket.file(path(name)).exists())[0];
        const photo = async () => (await room.collection(PHOTO.collection).doc(uid).get()).data();

        await denied(upload(large, PHOTO.maxBytes + 1));
        await denied(upload(large, 10, { owner: 'someone-else' }));
        await denied(upload(large, 10, { type: 'text/html' }));
        await denied(upload('other.jpg', 10));
        // Codes of stream-x have 10 characters. Its photos use the same bucket.
        const inParty = (other) => client.ref(storage, `${PHOTO.folder}/${other}/${uid}/${small}`);
        const picture = new Uint8Array(10).fill(1);
        await client.uploadBytes(inParty('22ABCDEFGH'), picture, { contentType: PHOTO.type });
        await client.deleteObject(inParty('22ABCDEFGH'));
        await denied(client.uploadBytes(inParty('2ABCDEFGH'), picture, { contentType: PHOTO.type }));
        await upload(small, 10);
        await upload(large, PHOTO.maxBytes);
        await denied(client.getMetadata(client.ref(storage, path(large))));

        // Without a membership, nothing is shown and the files go.
        await refused(PROBLEM.noParty);
        assert.equal(await exists(large), false);

        await room.set({ host: uid, createdAt: admin.Timestamp.fromMillis(now), endedAt: null });
        await room.collection(PARTY.members).doc(uid).set({ name: 'Ana', status: MEMBER.active });
        await refused(PROBLEM.badPhoto);

        await upload(small, 10);
        await upload(large, PHOTO.maxBytes);
        await sharePhoto(database, bucket, uid, code, now);
        const first = readSharedPhoto(await photo());
        const downloaded = await fetch(first.large);
        assert.equal(downloaded.headers.get('content-type'), PHOTO.type);
        assert.equal((await downloaded.arrayBuffer()).byteLength, PHOTO.maxBytes);

        // The function has its own check, for files that got past the rules.
        await bucket.file(path(large)).save(Buffer.alloc(PHOTO.maxBytes + 1), { contentType: PHOTO.type, resumable: false });
        await refused(PROBLEM.badPhoto);
        assert.equal(await exists(large), false);
        assert.equal(await exists(small), false);
        assert.equal(await photo(), undefined);

        await upload(small, 10);
        await upload(large, 10);
        await client.deleteObject(client.ref(storage, path(small)));
        await client.deleteObject(client.ref(storage, path(large)));
        assert.equal(await exists(small), false);
    } finally {
        await bucket.deleteFiles({ prefix: `${PHOTO.folder}/${code}/` });
        await database.recursiveDelete(room);
        await Promise.all([client.deleteApp(app), admin.deleteApp(server)]);
    }
});
