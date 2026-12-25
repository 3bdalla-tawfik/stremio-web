const { initializeApp } = require('firebase-admin/app');
const { initializeFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { HttpsError, onCall, onRequest } = require('firebase-functions/v2/https');
const { defineSecret, projectID } = require('firebase-functions/params');
const { runCommand, isPrivate } = require('./commands');
const { BOT, DISCORD, EPHEMERAL, INTERACTION, PARTY, PHOTO, PROBLEM, REPLY } = require('./constants');
const { answerNow, botClient, editAnswer, isFromDiscord } = require('./discord');
const { say } = require('./messages');
const { sharePhoto } = require('./photos');
const { ShareProblem, followRoom, linkApp, shareParty } = require('./sharing');

// REST starts faster than gRPC, and Discord waits only three seconds.
const database = initializeFirestore(initializeApp(), { preferRest: true });
const botToken = defineSecret(DISCORD.tokenSecret);
const options = { region: BOT.region, maxInstances: BOT.maxInstances };

// Discord sends every slash command here.
exports.discord = onRequest({ ...options, secrets: [botToken] }, async (request, response) => {
    const signed = request.method === 'POST' && request.rawBody && isFromDiscord({
        publicKey: DISCORD.publicKey,
        signature: request.get(DISCORD.signatureHeader),
        timestamp: request.get(DISCORD.timestampHeader),
        body: request.rawBody,
        now: Date.now(),
    });
    if (!signed) {
        response.status(401).send('Invalid request signature');
        return;
    }
    const interaction = request.body;
    if (interaction.type === INTERACTION.ping) {
        response.json({ type: REPLY.pong });
        return;
    }
    if (interaction.type !== INTERACTION.command) {
        response.status(400).send('Unsupported interaction');
        return;
    }

    // Accept first, so a slow database cannot miss Discord's deadline. The work must finish before the
    // response ends, because the function gets no processor time after that.
    try {
        await answerNow(interaction, {
            type: REPLY.deferredMessage,
            data: isPrivate(interaction.data.name) ? { flags: EPHEMERAL } : {},
        });
        let answer;
        try {
            answer = await runCommand(database, interaction, Date.now(), botClient(botToken.value()));
        } catch (failure) {
            console.error(`Command ${interaction.data.name}:`, failure);
            answer = say('Something went wrong. Try again in a moment.');
        }
        await editAnswer(interaction, answer);
    } catch (failure) {
        console.error(`Answer to ${interaction.data.name}:`, failure.message);
    }
    response.status(202).end();
});

// Runs an app request and reports problems that the person can fix.
const answerApp = (action) => async ({ auth, data }) => {
    if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.', { reason: PROBLEM.signIn });
    try {
        return await action(auth.uid, data?.code, Date.now());
    } catch (failure) {
        if (failure instanceof ShareProblem) throw new HttpsError('failed-precondition', failure.reason, { reason: failure.reason });
        throw failure;
    }
};
const botCall = (action) => onCall({ ...options, secrets: [botToken] },
    answerApp((...details) => action(database, botClient(botToken.value()), ...details)));

exports.linkDiscord = botCall(linkApp);
exports.shareParty = botCall(async (...details) => {
    await shareParty(...details);
    return {};
});
exports.sharePhoto = onCall(options, answerApp(async (...details) => {
    // The app uploads to this bucket by name, so the project's default bucket does not matter.
    await sharePhoto(database, getStorage().bucket(`${projectID.value()}${PHOTO.bucketSuffix}`), ...details);
    return {};
}));

exports.followParty = onDocumentUpdated(
    { ...options, document: `${PARTY.root}/{code}`, secrets: [botToken] },
    ({ data, params }) => followRoom(database, botClient(botToken.value()), params.code, data.before.data(), data.after.data()),
);
