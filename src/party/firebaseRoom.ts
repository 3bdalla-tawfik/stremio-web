import { FirebaseError, initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import {
    FieldPath, collection, connectFirestoreEmulator, doc, getDocFromServer, getFirestore, increment, onSnapshot,
    deleteDoc, runTransaction, serverTimestamp, updateDoc, type DocumentData, type Timestamp,
} from 'firebase/firestore';
import { FunctionsError, connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { StringFormat, connectStorageEmulator, deleteObject, getStorage, ref, uploadString } from 'firebase/storage';
import backgroundInterval from 'stremio/common/backgroundInterval';
import { BOT, BotError, readBotReason } from './discord/model';
import { PHOTO, PhotoError, readSharedPhoto, shrinkPhoto, validPhoto, type SharedPhoto } from './photo';
import {
    COMMAND, MEMBER, NO_PERMISSIONS, PARTY, PARTY_CONFIGURATION_REQUIRED, canControl, canTakeOver, heartbeatDue, hostOnline, initialPlayback,
    memberPlaybackIntent, nextPlayback, partyCode, playbackOn, pointAt, positionAt, sameMedia,
    type Media, type Member, type Permission, type PlaybackIntent, type ReadyCheck, type Room, type VideoLength,
} from './model';
import type { ScreenText } from './text/model';

type StoredRoom = Omit<Room, 'createdAt' | 'endedAt' | 'hostSince'> & {
    createdAt: Timestamp;
    endedAt: Timestamp | null;
    hostSince?: Timestamp | null;
};
type StoredReaction = { emoji: string; at: Timestamp | null };
type StoredMember = Omit<Member, 'lastSeen' | 'reaction'> & { lastSeen: Timestamp | null; reaction?: StoredReaction | null };
type Start = { media: Media | null; position: number };

const FILE_NOT_FOUND = 'storage/object-not-found';

export const PARTY_UNAVAILABLE = 'This party is unavailable. It may have ended or expired.';

export function logPartyFailure(operation: string, failure: unknown) {
    const cause = failure instanceof FirebaseError ? failure.code : failure instanceof Error ? failure.name : 'Unknown error';
    console.error(`Watch Party ${operation}:`, cause);
}

function readRoom(data: DocumentData): Room {
    const room = data as StoredRoom;
    return {
        ...room,
        createdAt: room.createdAt.toMillis(),
        endedAt: room.endedAt?.toMillis() ?? null,
        hostSince: room.hostSince?.toMillis() ?? null,
    };
}

function readMember(data: DocumentData): Member {
    const member = data as StoredMember;
    const reactedAt = member.reaction?.at?.toMillis();
    return {
        ...member,
        lastSeen: member.lastSeen?.toMillis() ?? null,
        reaction: member.reaction && reactedAt !== undefined ? { emoji: member.reaction.emoji, at: reactedAt } : null,
    };
}

function initializeRoomClient() {
    const config = process.env.PARTY_FIREBASE_CONFIG;
    const useEmulator = process.env.PARTY_FIREBASE_EMULATOR === '1';
    if (!config && !useEmulator) throw new Error(PARTY_CONFIGURATION_REQUIRED);

    const { projectId, host, authPort, firestorePort, storagePort } = PARTY.emulator;
    const options: FirebaseOptions = useEmulator ? { projectId, apiKey: projectId } : JSON.parse(config!);
    const app = initializeApp(options, PARTY.root);
    const auth = getAuth(app);
    const database = getFirestore(app);
    const functions = getFunctions(app, BOT.region);
    const storage = getStorage(app, `gs://${options.projectId}.firebasestorage.app`);
    storage.maxUploadRetryTime = PHOTO.timeoutMs;
    storage.maxOperationRetryTime = PHOTO.timeoutMs;
    if (useEmulator) {
        connectStorageEmulator(storage, host, storagePort);
        connectFunctionsEmulator(functions, host, BOT.emulatorPort);
        connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
        connectFirestoreEmulator(database, host, firestorePort);
    }

    let offset = 0;
    let signingIn: ReturnType<typeof signInAnonymously> | undefined;
    const now = () => Date.now() + offset;
    const roomRef = (code: string) => doc(database, PARTY.root, code);
    const membersRef = (code: string) => collection(roomRef(code), PARTY.members);
    const memberRef = (code: string, uid: string) => doc(membersRef(code), uid);
    const photosRef = (code: string) => collection(roomRef(code), PHOTO.collection);
    const photoFile = (code: string, uid: string, name: string) => ref(storage, `${PHOTO.folder}/${code}/${uid}/${name}`);

    async function identify() {
        await auth.authStateReady();
        if (auth.currentUser) return auth.currentUser.uid;
        signingIn ??= signInAnonymously(auth).finally(() => { signingIn = undefined; });
        return (await signingIn).user.uid;
    }

    // Calls one of the app's Firebase Functions. Problems that the person can fix become a BotError.
    async function callFunction<Answer>(name: typeof BOT.link | typeof BOT.share | typeof PHOTO.share, code: string) {
        await identify();
        try {
            return (await httpsCallable<{ code: string }, Answer>(functions, name)({ code })).data;
        } catch (failure) {
            const reason = failure instanceof FunctionsError ? readBotReason(failure.details) : null;
            throw reason === null ? failure : new BotError(reason);
        }
    }

    async function openRoom(code: string, uid: string) {
        const snapshot = await getDocFromServer(roomRef(code));
        if (!snapshot.exists()) throw new Error(PARTY_UNAVAILABLE);
        const room = readRoom(snapshot.data());
        if (room.endedAt !== null) throw new Error(PARTY_UNAVAILABLE);
        return { code, uid, room, host: room.host === uid };
    }

    return {
        now,
        // Watch stats share this sign-in and database.
        identify,
        database,
        async create(start: () => Start, name: string) {
            const uid = await identify();
            const { media, position } = start();
            const code = partyCode();
            await runTransaction(database, async (transaction) => {
                transaction.set(roomRef(code), {
                    host: uid,
                    media,
                    mediaRevision: 0,
                    createdAt: serverTimestamp(),
                    endedAt: null,
                    bufferSeconds: PARTY.defaultBufferSeconds,
                    playback: initialPlayback(position, now()),
                });
                transaction.set(memberRef(code, uid), {
                    name, status: MEMBER.active, permissions: NO_PERMISSIONS, lastSeen: null, heartbeatId: null,
                });
            });
            return openRoom(code, uid);
        },
        async join(code: string, name: string) {
            const uid = await identify();
            const membership = memberRef(code, uid);
            try {
                await runTransaction(database, async (transaction) => {
                    const previous = await transaction.get(membership);
                    if (previous.exists()) {
                        if (previous.data().status === MEMBER.kicked) throw new Error(PARTY_UNAVAILABLE);
                        if (previous.data().name !== name) transaction.update(membership, { name });
                    } else {
                        transaction.set(membership, {
                            name, status: MEMBER.active, permissions: NO_PERMISSIONS, lastSeen: null, heartbeatId: null,
                        });
                    }
                });
                return await openRoom(code, uid);
            } catch (error) {
                if (error instanceof FirebaseError && error.code === 'permission-denied') throw new Error(PARTY_UNAVAILABLE);
                throw error;
            }
        },
        watch(
            code: string,
            uid: string,
            startsAsHost: boolean,
            onRoom: (room: Room | null) => void,
            onMembers: (members: Record<string, Member>) => void,
            onConnected: (connected: boolean) => void,
            onError: (error: Error) => void,
        ) {
            const membership = memberRef(code, uid);
            const reference = roomRef(code);
            let watching = true;
            let isHost = startsAsHost;
            // Until its first report as host, a new host's last report is an old one from its time as a guest.
            let promoted = false;
            let sending = false;
            let roomFromServer = false;
            let submittedAt = 0;
            // Any member's heartbeat proves that this device still receives the room.
            let heardAt = 0;
            let synchronized = false;
            let heartbeatId: string | null = null;
            let acknowledgedId: string | null = null;

            const updateConnection = () => {
                onConnected(roomFromServer && synchronized && Date.now() - heardAt < PARTY.hostTimeoutMs);
            };
            const heartbeat = async () => {
                updateConnection();
                const time = Date.now();
                if (sending || (synchronized && !heartbeatDue(isHost, time - submittedAt, time - heardAt))) return;
                sending = true;
                submittedAt = Date.now();
                heartbeatId = partyCode();
                const checksGap = isHost && !promoted;
                try {
                    await runTransaction(database, async (transaction) => {
                        if (!watching) return;
                        if (checksGap) {
                            const member = await transaction.get(membership);
                            const seen = member.exists() ? readMember(member.data()).lastSeen : null;
                            if (seen !== null && now() - seen >= PARTY.hostTimeoutMs) {
                                const snapshot = await transaction.get(reference);
                                if (snapshot.exists()) {
                                    const { host, playback } = readRoom(snapshot.data());
                                    // Someone may have taken over during the gap.
                                    if (host === uid && playbackOn(playback)) {
                                        const stoppedAt = Math.floor(seen) + PARTY.hostTimeoutMs;
                                        const position = positionAt(pointAt(playback, stoppedAt), stoppedAt);
                                        transaction.update(reference, { playback: nextPlayback(playback, { kind: COMMAND.hold, position }, stoppedAt, uid) });
                                    }
                                }
                            }
                        }
                        transaction.update(membership, { lastSeen: serverTimestamp(), heartbeatId });
                    });
                    promoted = false;
                } catch (error) {
                    if (watching) {
                        logPartyFailure('presence heartbeat', error);
                        if (error instanceof FirebaseError && error.code === 'permission-denied') onError(error);
                    }
                } finally {
                    sending = false;
                }
            };

            const stopRoom = onSnapshot(reference, { includeMetadataChanges: true }, (snapshot) => {
                roomFromServer = !snapshot.metadata.fromCache;
                updateConnection();
                if (roomFromServer && !snapshot.metadata.hasPendingWrites) {
                    const room = snapshot.exists() ? readRoom(snapshot.data()) : null;
                    if (room !== null && (room.host === uid) !== isHost) {
                        isHost = room.host === uid;
                        promoted = isHost;
                        if (isHost) void heartbeat();
                    }
                    onRoom(room);
                }
            }, onError);
            const stopMembers = onSnapshot(membersRef(code), { includeMetadataChanges: true }, (snapshot) => {
                if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
                heardAt = Date.now();
                const members = Object.fromEntries(snapshot.docs.map((entry) => [entry.id, readMember(entry.data())]));
                const ownSeen = members[uid]?.lastSeen;
                const ownHeartbeat = snapshot.docs.find((entry) => entry.id === uid)?.data().heartbeatId;
                if (ownSeen !== undefined && ownSeen !== null && ownHeartbeat === heartbeatId && ownHeartbeat !== acknowledgedId) {
                    acknowledgedId = ownHeartbeat;
                    synchronized = true;
                    offset = Math.round(ownSeen - (submittedAt + heardAt) / 2);
                }
                updateConnection();
                onMembers(members);
            }, onError);

            void heartbeat();
            const stopTimer = backgroundInterval(() => void heartbeat(), PARTY.hostHeartbeatMs);
            return () => {
                watching = false;
                stopTimer();
                stopMembers();
                stopRoom();
            };
        },
        async publish(code: string, mediaRevision: number, revision: number, intent: PlaybackIntent) {
            const uid = await identify();
            const reference = roomRef(code);
            return runTransaction(database, async (transaction) => {
                const snapshot = await transaction.get(reference);
                if (!snapshot.exists()) return;
                const room = readRoom(snapshot.data());
                if (room.endedAt !== null || room.media === null || room.mediaRevision !== mediaRevision || room.playback.revision !== revision) return;
                const isHost = uid === room.host;
                if (!isHost) {
                    const author = await transaction.get(memberRef(code, uid));
                    if (!author.exists()) return;
                    const member = readMember(author.data());
                    if (member.status !== MEMBER.active || !canControl(false, member.permissions, intent)) return;
                    const host = await transaction.get(memberRef(code, room.host));
                    if (!host.exists() || !hostOnline(readMember(host.data()), now(), room.hostSince)) return;
                }
                const at = now();
                const command = isHost ? intent : memberPlaybackIntent(room.playback, intent, at);
                transaction.update(reference, { playback: nextPlayback(room.playback, command, at, uid) });
            });
        },
        async share(code: string, media: Media) {
            const reference = roomRef(code);
            await runTransaction(database, async (transaction) => {
                const snapshot = await transaction.get(reference);
                if (!snapshot.exists()) throw new Error(PARTY_UNAVAILABLE);
                const room = readRoom(snapshot.data());
                if (room.endedAt !== null) throw new Error(PARTY_UNAVAILABLE);
                if (!sameMedia(room.media, media)) {
                    transaction.update(reference, {
                        media,
                        mediaRevision: room.mediaRevision + 1,
                        playback: initialPlayback(0, now()),
                    });
                }
            });
        },
        // Returns the name of the connected Discord server.
        linkDiscord: async (code: string) => (await callFunction<{ server: string }>(BOT.link, code)).server,
        async shareToDiscord(code: string) {
            await callFunction(BOT.share, code);
        },
        setBuffer: (code: string, seconds: number) => updateDoc(roomRef(code), { bufferSeconds: seconds }),
        setName: (code: string, uid: string, name: string) => updateDoc(memberRef(code, uid), { name }),
        react: (code: string, uid: string, emoji: string) =>
            updateDoc(memberRef(code, uid), 'reaction', { emoji, at: serverTimestamp() }, new FieldPath('emojis', emoji), increment(1)),
        showText: (code: string, screenText: ScreenText) => updateDoc(roomRef(code), { screenText }),
        // Null cancels the check.
        askReady: (code: string, readyCheck: ReadyCheck | null) => updateDoc(roomRef(code), { readyCheck }),
        answerReady: (code: string, uid: string, checkAt: number) => updateDoc(memberRef(code, uid), { ready: checkAt }),
        reportVideo: (code: string, uid: string, video: VideoLength) => updateDoc(memberRef(code, uid), { video }),
        handOver: (code: string, uid: string) => updateDoc(roomRef(code), { host: uid, hostSince: serverTimestamp() }),
        // Returns false when the host came back or someone else was faster.
        takeOver: (code: string, uid: string) => runTransaction(database, async (transaction) => {
            const reference = roomRef(code);
            const snapshot = await transaction.get(reference);
            if (!snapshot.exists()) throw new Error(PARTY_UNAVAILABLE);
            const room = readRoom(snapshot.data());
            const snapshotOfHost = await transaction.get(memberRef(code, room.host));
            if (!snapshotOfHost.exists()) return false;
            const host = readMember(snapshotOfHost.data());
            const at = now();
            if (!canTakeOver(host, at, room.hostSince)) return false;
            // Everyone stopped when the host was lost, so the time since then has not been watched.
            const lostAt = Math.floor(Math.max(host.lastSeen ?? 0, room.hostSince ?? 0)) + PARTY.hostTimeoutMs;
            const position = positionAt(pointAt(room.playback, lostAt), lostAt);
            transaction.update(reference, {
                host: uid,
                hostSince: serverTimestamp(),
                ...(playbackOn(room.playback) && { playback: nextPlayback(room.playback, { kind: COMMAND.hold, position }, at, uid) }),
            });
            return true;
        }),
        watchPhotos(code: string, onPhotos: (photos: Record<string, SharedPhoto>) => void, onError: (error: Error) => void) {
            return onSnapshot(photosRef(code), (snapshot) => {
                onPhotos(Object.fromEntries(snapshot.docs.flatMap((entry) => {
                    const photo = readSharedPhoto(entry.data());
                    return photo === null ? [] : [[entry.id, photo]];
                })));
            }, onError);
        },
        // Uploads the photo as JPEG files. The party sees them once the function has checked them.
        async savePhoto(code: string, uid: string, image: string) {
            if (!validPhoto(image)) throw new PhotoError('The image is too large.');
            const { small, large } = PHOTO.files;
            await Promise.all([
                uploadString(photoFile(code, uid, small), await shrinkPhoto(image), StringFormat.DATA_URL),
                uploadString(photoFile(code, uid, large), image, StringFormat.DATA_URL),
            ]);
            await callFunction(PHOTO.share, code);
        },
        // The document goes last, so a failed removal can be repeated.
        async removePhoto(code: string, uid: string) {
            const reference = doc(photosRef(code), uid);
            if (!(await getDocFromServer(reference)).exists()) return;
            await Promise.all(Object.values(PHOTO.files).map(async (name) => {
                try {
                    await deleteObject(photoFile(code, uid, name));
                } catch (failure) {
                    if (!(failure instanceof FirebaseError) || failure.code !== FILE_NOT_FOUND) throw failure;
                }
            }));
            await deleteDoc(reference);
        },
        setPermission: (code: string, uid: string, permission: Permission, enabled: boolean) =>
            updateDoc(memberRef(code, uid), `permissions.${permission}`, enabled),
        kick: (code: string, uid: string) => updateDoc(memberRef(code, uid), { status: MEMBER.kicked }),
        leave: (code: string, uid: string) => runTransaction(database, async (transaction) => {
            transaction.delete(memberRef(code, uid));
        }),
        end: (code: string) => runTransaction(database, async (transaction) => {
            transaction.update(roomRef(code), { endedAt: serverTimestamp() });
        }),
    };
}

let client: ReturnType<typeof initializeRoomClient> | undefined;
export const getRoomClient = () => client ??= initializeRoomClient();
