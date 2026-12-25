const { randomUUID } = require('node:crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { PARTY, PHOTO, PROBLEM } = require('./constants');
const { isOpen, validCode } = require('./party');
const { ShareProblem } = require('./sharing');

const NOT_FOUND = 404;

async function readDetails(file) {
    try {
        const [details] = await file.getMetadata();
        return details;
    } catch (failure) {
        if (failure.code === NOT_FOUND) return null;
        throw failure;
    }
}

const isAllowed = (details) => details !== null && details.contentType === PHOTO.type &&
    Number(details.size) > 0 && Number(details.size) <= PHOTO.maxBytes;

// Each share gets a new link, so earlier links stop working and nobody sees an older cached photo.
async function createLink(file) {
    const token = randomUUID();
    await file.setMetadata({ cacheControl: PHOTO.cacheControl, metadata: { firebaseStorageDownloadTokens: token } });
    const emulator = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
    const host = emulator ? `http://${emulator}` : PHOTO.host;
    return `${host}/v0/b/${file.bucket.name}/o/${encodeURIComponent(file.name)}?alt=media&token=${token}`;
}

// Checks the files a member uploaded, then shows them to the party. Refused files are deleted.
// Only this function writes photo links, and Firestore rules show them to the party alone.
async function sharePhoto(database, bucket, uid, code, now) {
    if (!validCode(code)) throw new ShareProblem(PROBLEM.noParty);
    const room = database.collection(PARTY.root).doc(code);
    const photo = room.collection(PHOTO.collection).doc(uid);
    const names = Object.keys(PHOTO.files);
    const files = names.map((name) => bucket.file(`${PHOTO.folder}/${code}/${uid}/${PHOTO.files[name]}`));
    const refuse = async (reason) => {
        await Promise.all([photo.delete(), ...files.map((file) => file.delete({ ignoreNotFound: true }))]);
        throw new ShareProblem(reason);
    };

    const [roomSnapshot, member] = await database.getAll(room, room.collection(PARTY.members).doc(uid));
    if (!isOpen(roomSnapshot.data(), now) || member.data()?.status !== PARTY.active) return refuse(PROBLEM.noParty);
    if (!(await Promise.all(files.map(readDetails))).every(isAllowed)) return refuse(PROBLEM.badPhoto);

    const links = await Promise.all(files.map(createLink));
    await photo.set({ ...Object.fromEntries(names.map((name, index) => [name, links[index]])), at: FieldValue.serverTimestamp() });
}

module.exports = { sharePhoto };
