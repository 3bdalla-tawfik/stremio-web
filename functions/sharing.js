const { DISCORD_ERROR, BOT, PARTY, PROBLEM, STORE } = require('./constants');
const { DiscordError } = require('./discord');
const { inviteCard, recapCard } = require('./messages');
const { addToHistory, describeChange, findTitle, isOpen, validCode } = require('./party');
const { addTitle, addToRecap, changeId, newRecap, playedBefore, summarize } = require('./recap');

// Something the person can fix. index.js passes the reason on to the app.
class ShareProblem extends Error {
    constructor(reason) {
        super(reason);
        this.name = 'ShareProblem';
        this.reason = reason;
    }
}

const isGone = (failure) => failure instanceof DiscordError && failure.status === 404;
const cannotPost = (failure) => failure instanceof DiscordError &&
    [DISCORD_ERROR.unknownChannel, DISCORD_ERROR.missingAccess, DISCORD_ERROR.missingPermissions].includes(failure.code);

// Connects an app to the server where the person ran /connect. Each code works once.
async function linkApp(database, bot, uid, code, now) {
    if (!validCode(code)) throw new ShareProblem(PROBLEM.badCode);
    const invite = database.collection(STORE.invites).doc(code);
    const { guildId, userId } = await database.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(invite);
        if (!snapshot.exists || snapshot.data().expiresAt < now) throw new ShareProblem(PROBLEM.badCode);
        const found = snapshot.data();
        transaction.delete(invite);
        transaction.set(database.collection(STORE.links).doc(uid), { guildId: found.guildId, userId: found.userId, sharedAt: 0 });
        return found;
    });
    try {
        const [guild] = await Promise.all([bot.getGuild(guildId), bot.getMember(guildId, userId)]);
        return { server: guild.name };
    } catch (failure) {
        if (isGone(failure) || cannotPost(failure)) throw new ShareProblem(PROBLEM.noAccess);
        throw failure;
    }
}

// Posts the member's open party in the server that their app is connected to.
async function shareParty(database, bot, uid, code, now) {
    if (!validCode(code)) throw new ShareProblem(PROBLEM.noParty);
    const linkReference = database.collection(STORE.links).doc(uid);
    const roomReference = database.collection(PARTY.root).doc(code);

    const { link, room } = await database.runTransaction(async (transaction) => {
        const [linkSnapshot, roomSnapshot, memberSnapshot] = await transaction.getAll(
            linkReference, roomReference, roomReference.collection(PARTY.members).doc(uid),
        );
        if (!linkSnapshot.exists) throw new ShareProblem(PROBLEM.notLinked);
        if (!isOpen(roomSnapshot.data(), now) || memberSnapshot.data()?.status !== PARTY.active) throw new ShareProblem(PROBLEM.noParty);
        if (roomSnapshot.data().media === null) throw new ShareProblem(PROBLEM.noTitle);
        if (now - linkSnapshot.data().sharedAt < BOT.shareCooldownMs) throw new ShareProblem(PROBLEM.tooSoon);
        transaction.update(linkReference, { sharedAt: now });
        return { link: linkSnapshot.data(), room: roomSnapshot.data() };
    });

    const { guildId, userId } = link;
    const serverReference = database.collection(STORE.servers).doc(guildId);
    const channelId = (await serverReference.get()).data()?.channelId;
    if (!channelId) throw new ShareProblem(PROBLEM.notSetUp);

    try {
        // Someone who left the server can no longer post there.
        await bot.getMember(guildId, userId);
    } catch (failure) {
        if (!isGone(failure) && !cannotPost(failure)) throw failure;
        await linkReference.delete();
        throw new ShareProblem(PROBLEM.notLinked);
    }

    const title = await findTitle(room.media);
    let message;
    try {
        message = await bot.sendMessage(channelId, inviteCard({ code, title, sharedBy: userId, ended: false }));
    } catch (failure) {
        if (cannotPost(failure)) throw new ShareProblem(PROBLEM.noAccess);
        throw failure;
    }

    const partyReference = database.collection(STORE.parties).doc(code);
    await database.runTransaction(async (transaction) => {
        const previous = (await transaction.get(partyReference)).data();
        transaction.set(partyReference, {
            guildId, channelId, messageId: message.id, sharedBy: userId, title, history: previous?.history ?? [],
            recap: previous?.recap ?? newRecap(title),
        });
        transaction.set(serverReference, { partyCode: code }, { merge: true });
    });
}

// Posts what happened in the party, once. Events can arrive twice.
async function postRecap(database, bot, code) {
    const reference = database.collection(STORE.parties).doc(code);
    const shared = await database.runTransaction(async (transaction) => {
        const current = (await transaction.get(reference)).data();
        // Parties shared before the recap existed have nothing to tell.
        if (!current?.recap || current.recapped) return null;
        transaction.update(reference, { recapped: true });
        return current;
    });
    if (shared === null) return;
    const members = await database.collection(PARTY.root).doc(code).collection(PARTY.members).get();
    const summary = summarize(shared.recap, members.docs.map((member) => member.data()));
    if (summary !== null) await bot.sendMessage(shared.channelId, recapCard(summary));
}

// Keeps the posted message, the history and the recap current. Parties that nobody shared cost one read.
async function followRoom(database, bot, code, before, after) {
    const ended = before.endedAt === null && after.endedAt !== null;
    const newTitle = before.mediaRevision !== after.mediaRevision && after.media !== null;
    const change = describeChange(before, after);
    const playedMs = playedBefore(before, after);
    if (!ended && !newTitle && change === null && playedMs === 0) return;

    const reference = database.collection(STORE.parties).doc(code);
    const shared = (await reference.get()).data();
    if (!shared) return;

    if (change !== null || playedMs > 0) {
        const member = !change || change.by === null ? undefined :
            await database.collection(PARTY.root).doc(code).collection(PARTY.members).doc(change.by).get();
        const name = member?.data()?.name ?? '';
        await database.runTransaction(async (transaction) => {
            const current = (await transaction.get(reference)).data();
            if (!current) return;
            transaction.update(reference, {
                ...(change !== null && { history: addToHistory(current.history, { ...change, name }) }),
                recap: addToRecap(current.recap ?? newRecap(current.title), { id: changeId(after), playedMs, change, name }),
            });
        });
    }
    if (!ended && !newTitle) return;

    const title = newTitle ? await findTitle(after.media) : shared.title;
    if (newTitle) {
        // Events can arrive late, so an older title must not replace a newer one.
        const room = (await database.collection(PARTY.root).doc(code).get()).data();
        if (room?.mediaRevision !== after.mediaRevision) return;
        await database.runTransaction(async (transaction) => {
            const current = (await transaction.get(reference)).data();
            if (current) transaction.update(reference, { title, history: [], recap: addTitle(current.recap ?? newRecap(current.title), title) });
        });
    }
    try {
        const card = inviteCard({ code, title, sharedBy: shared.sharedBy, ended: after.endedAt !== null });
        if (ended) await postRecap(database, bot, code);
        await bot.editMessage(shared.channelId, shared.messageId, card);
    } catch (failure) {
        // Someone deleted the message or closed the channel. The party itself goes on.
        if (!isGone(failure) && !cannotPost(failure)) throw failure;
        console.warn('Party message is no longer available:', failure.message);
    }
}

module.exports = { ShareProblem, followRoom, linkApp, shareParty };
