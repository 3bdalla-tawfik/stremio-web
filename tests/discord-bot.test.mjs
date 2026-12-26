import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { BOT_PROBLEM, readBotReason } from '../src/party/discord/model.ts';
import { PARTY, initialPlayback, nextPlayback } from '../src/party/model.ts';
import { TEXT, TEXT_STYLE, validScreenText } from '../src/party/text/model.ts';
import { UPDATE } from '../src/party/update/model.ts';

// The bot also serves stream-x and lives in that project, next to this one.
const load = createRequire(new URL('../../stream-x/functions/index.js', import.meta.url));
const constants = load('./constants');
const { definitions, runCommand } = load('./commands');
const { findTimeZone, readMoment } = load('./planning');
const { addTitle, addToRecap, changeId, newRecap, playedBefore, summarize } = load('./recap');
const { cleanText, readTextOptions, senderName } = load('./screenText');
const { DiscordError, isFromDiscord } = load('./discord');
const { describeEntry, inviteCard, plain, recapCard, releaseCard } = load('./messages');
const { findRelease } = load('./release');
const { addToHistory, describeChange, findTitle, positionAt, validCode, watching } = load('./party');
const { COMMAND, DISCORD_ERROR, PERMISSION, PROBLEM, STORE } = constants;

const CODE = 'ABCDEFGH';
const MOVIE = { type: 'movie', id: 'tt1160419', videoId: 'tt1160419' };
const stamp = (at) => ({ toMillis: () => at });

test('the bot repeats the limits and problems of the app', () => {
    assert.equal(constants.PARTY.root, PARTY.root);
    assert.equal(constants.PARTY.members, PARTY.members);
    assert.equal(constants.PARTY.codeAlphabet, PARTY.codeAlphabet);
    assert.equal(constants.PARTY.codeLength, PARTY.codeLength);
    assert.equal(constants.PARTY.maxAgeMs, PARTY.maxRoomAge);
    assert.equal(constants.PARTY.hostTimeoutMs, PARTY.hostTimeoutMs);
    assert.equal(constants.PARTY.guestTimeoutMs, PARTY.guestTimeoutMs);
    assert.deepEqual(Object.values(PROBLEM).sort(), Object.keys(BOT_PROBLEM).sort());
    assert.equal(readBotReason({ reason: PROBLEM.noParty }), PROBLEM.noParty);
    assert.equal(readBotReason({ reason: 'toString' }), null);
    assert.equal(readBotReason(null), null);
});

test('/text cleans its input and offers only styles and lengths that the player knows', () => {
    assert.deepEqual(constants.SHARED_TEXT_STYLE, TEXT_STYLE);
    assert.equal(constants.TEXT.maxLength, TEXT.maxLength);
    assert.equal(constants.TEXT.maxSenderLength, TEXT.maxSenderLength);
    assert.deepEqual(constants.TEXT.secondChoices, TEXT.secondChoices);
    const [message, style, seconds] = definitions.find(({ name }) => name === COMMAND.text).options;
    assert.equal(message.required, true);
    assert.deepEqual(style.choices.map(({ value }) => value), Object.values(constants.TEXT_STYLE));
    assert.deepEqual(seconds.choices.map(({ value }) => value), TEXT.secondChoices);

    assert.equal(cleanText('  hi\n\u202Ethere <a:party:123> '), 'hi there :party:');
    assert.equal(Array.from(cleanText('🔥'.repeat(200))).length, TEXT.maxLength);
    assert.equal(cleanText(undefined), '');
    assert.deepEqual(readTextOptions([{ name: 'message', value: 'Run' }]), { text: 'Run', style: 'title', seconds: 4 });
    assert.deepEqual(readTextOptions([{ name: 'message', value: 'Run' }, { name: 'style', value: 'toString' }, { name: 'seconds', value: 60 }]),
        { text: 'Run', style: 'title', seconds: 4 });
    assert.equal(senderName({ nick: null, user: { global_name: 'Ana', username: 'ana1' } }), 'Ana');
});

test('only recent requests signed by Discord are accepted', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const key = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
    const now = 1_800_000_000_000;
    const timestamp = String(now / 1000);
    const body = Buffer.from('{"type":1}');
    const signature = sign(null, Buffer.concat([Buffer.from(timestamp), body]), privateKey).toString('hex');
    const request = { publicKey: key, signature, timestamp, body, now };
    assert.equal(isFromDiscord(request), true);
    assert.equal(isFromDiscord({ ...request, body: Buffer.from('{"type":2}') }), false);
    assert.equal(isFromDiscord({ ...request, now: now + 10 * 60 * 1000 }), false);
    assert.equal(isFromDiscord({ ...request, signature: undefined }), false);
    assert.equal(isFromDiscord({ ...request, signature: 'zz' }), false);
    assert.equal(isFromDiscord({ ...request, timestamp: undefined }), false);
    assert.equal(isFromDiscord({ ...request, publicKey: constants.DISCORD.publicKey }), false);
});

test('history names who paused, survives repeated and late events, and skips buffering', () => {
    const paused = initialPlayback(0, 0);
    const playing = nextPlayback(paused, { kind: 'play', position: 0 }, 1000, 'host');
    const talk = nextPlayback(playing, { kind: 'talk', position: 5000, speaker: 'Sam' }, 6000, 'host');
    const resumed = nextPlayback(talk, { kind: 'play', position: 5000 }, 9000, 'host');
    const buffering = nextPlayback(resumed, { kind: 'buffer', position: 6000 }, 10000, 'host');
    const room = (playback, mediaRevision = 0) => ({ playback, mediaRevision });

    const first = describeChange(room(paused), room(playing));
    const second = describeChange(room(playing), room(talk));
    const third = describeChange(room(talk), room(resumed));
    assert.equal(describeChange(room(resumed), room(buffering)), null);
    assert.equal(describeChange(room(playing), room(playing)), null);
    assert.equal(describeChange(room(playing), room(paused, 1)), null);

    const history = [second, first, second, third].reduce(addToHistory, []);
    assert.deepEqual(history.map(({ kind }) => kind), ['play', 'talk', 'play']);
    assert.match(describeEntry({ ...first, name: 'Alex' }), /Alex played at 0:00/);
    assert.match(describeEntry(second), /because Sam was talking/);
    assert.match(describeEntry(third), /Resumed .* after talking/);
    assert.equal(positionAt(playing, 1000 + PARTY.commandLeadMs + 2000), 2000);
});

test('messages cannot carry formatting, pings or a join button for an ended party', () => {
    assert.equal(plain('@everyone **hi** <@1>'), '\\@everyone \\*\\*hi\\*\\* \\<\\@1\\>');
    assert.equal(plain('  '), 'Someone');
    const title = { name: 'Dune', year: '2021', poster: 'https://example.test/poster.jpg' };
    const open = inviteCard({ code: CODE, title, sharedBy: '1', ended: false });
    assert.equal(open.components[0].components[0].url, `${constants.BOT.joinPage}${CODE}`);
    assert.deepEqual(open.allowed_mentions, { parse: [] });
    const ended = inviteCard({ code: CODE, title, sharedBy: '1', ended: true });
    assert.deepEqual(ended.components, []);
    assert.doesNotMatch(JSON.stringify(ended), new RegExp(CODE));
});

test('titles come from Cinemeta and fall back to a plain name', async () => {
    const answer = (meta) => async () => ({ ok: true, json: async () => ({ meta }) });
    assert.deepEqual(await findTitle(MOVIE, answer({ name: 'Dune', releaseInfo: '2021', poster: 'http://insecure.test/x.jpg' })),
        { name: 'Dune', poster: null, year: '2021' });
    const episode = { type: 'series', id: 'tt1', videoId: 'tt1:2:3' };
    assert.equal((await findTitle(episode, answer({ name: 'Show', videos: [{ id: 'tt1:2:3', season: 2, episode: 3 }] }))).name, 'Show · S2 E3');
    assert.equal((await findTitle(MOVIE, async () => { throw new Error('offline'); })).name, 'A movie');
    assert.equal((await findTitle({ ...MOVIE, id: 'yt:1' }, () => assert.fail('must not look up'))).name, 'A movie');
});

test('/link offers the published app and nothing before the first upload', async () => {
    const answer = (status, body) => async () => ({ status, ok: status === 200, json: async () => body });
    assert.ok(constants.RELEASE.file.endsWith(`/o/${encodeURIComponent(UPDATE.file)}`));
    const release = await findRelease(answer(200, { metadata: { version: '3' } }));
    assert.deepEqual(release, { version: 3, address: `${constants.RELEASE.file}?alt=media` });
    assert.equal(await findRelease(answer(404)), null);
    await assert.rejects(findRelease(answer(500)), /answered 500/);
    await assert.rejects(findRelease(answer(200, {})), /no version/);
    const card = releaseCard(release);
    assert.match(card.embeds[0].title, /version 3$/);
    assert.equal(card.components[0].components[0].url, release.address);
    assert.ok(definitions.some(({ name }) => name === COMMAND.link));
});

test('/schedule reads dates and times in the time zone of the server', () => {
    assert.equal(findTimeZone('europe/warsaw'), 'Europe/Warsaw');
    assert.equal(findTimeZone('New York'), 'America/New_York');
    assert.equal(findTimeZone('Narnia'), null);
    assert.equal(findTimeZone(''), null);

    // Wednesday, 23:30 UTC, which is Thursday in Warsaw.
    const now = Date.UTC(2027, 0, 6, 23, 30);
    const read = (date, time, zone = 'Europe/Warsaw') => {
        const at = readMoment(date, time, zone, now);
        return at === null ? null : new Date(at).toISOString();
    };
    assert.equal(read('today', '21:00'), '2027-01-07T20:00:00.000Z');
    assert.equal(read('Tomorrow', '9pm'), '2027-01-08T20:00:00.000Z');
    assert.equal(read('wednesday', '9:30 PM'), '2027-01-13T20:30:00.000Z');
    assert.equal(read('2027-07-01', '21:00'), '2027-07-01T19:00:00.000Z', 'summer time');
    // Clocks change on this day, before and after these times.
    assert.equal(read('2027-03-28', '01:00'), '2027-03-28T00:00:00.000Z');
    assert.equal(read('2027-03-28', '21:00'), '2027-03-28T19:00:00.000Z');
    assert.equal(read('2027-01-31', '12am', 'America/New_York'), '2027-01-31T05:00:00.000Z');
    ['2027-02-31', '31/01/2027', 'someday'].forEach((date) => assert.equal(read(date, '21:00'), null));
    ['25:00', '9:70', '13pm', 'nine'].forEach((time) => assert.equal(read('today', time), null));
});

test('/poll and /schedule respect permissions and send valid requests', async () => {
    const now = Date.UTC(2027, 0, 6, 12);
    const calls = [];
    let refuse = false;
    const bot = {
        sendMessage: async (channel, message) => { calls.push([channel, message]); },
        createEvent: async (guild, event) => {
            if (refuse) throw new DiscordError(403, DISCORD_ERROR.missingPermissions);
            calls.push([guild, event]);
            return { id: 'event' };
        },
    };
    let server = { timeZone: 'Europe/Warsaw' };
    const database = { collection: () => ({ doc: () => ({ get: async () => ({ data: () => server }) }) }) };
    const canPost = PERMISSION.viewChannel | PERMISSION.sendMessages | PERMISSION.sendPolls;
    const command = async (name, values, allowed = canPost) => (await runCommand(database, {
        data: { name, options: Object.entries(values).map(([option, value]) => ({ name: option, value })) },
        guild_id: 'guild', channel_id: 'channel', app_permissions: String(allowed), member: { user: { id: '42' } },
    }, now, bot)).content;

    assert.match(await command(COMMAND.poll, { movie1: 'Dune', movie2: 'Heat' }, PERMISSION.viewChannel), /cannot create polls/);
    assert.match(await command(COMMAND.poll, { movie1: 'Dune', movie2: ' Dune ' }), /two different/);
    assert.equal(calls.length, 0);
    assert.match(await command(COMMAND.poll, { movie1: 'Dune', movie2: 'Heat', movie3: 'x'.repeat(90), hours: 999 }), /poll is up/);
    const { poll, allowed_mentions: mentions } = calls[0][1];
    assert.deepEqual(mentions, { parse: [] });
    assert.equal(poll.duration, 24);
    assert.deepEqual(poll.answers.map(({ poll_media: { text } }) => text.length), [4, 4, 55]);

    const night = { movie: 'Dune', date: 'friday', time: '21:00' };
    assert.match(await command(COMMAND.schedule, night), /<t:1799438400:F>\nhttps:\/\/discord\.com\/events\/guild\/event/);
    const event = calls[1][1];
    assert.equal(event.scheduled_start_time, '2027-01-08T20:00:00.000Z');
    assert.equal(event.scheduled_end_time, '2027-01-08T23:00:00.000Z');
    assert.match(await command(COMMAND.schedule, { ...night, date: '2020-01-01' }), /has passed/);
    assert.match(await command(COMMAND.schedule, { ...night, date: '2029-01-01' }), /next year/);
    assert.match(await command(COMMAND.schedule, { ...night, time: 'late' }), /cannot read/);
    refuse = true;
    assert.match(await command(COMMAND.schedule, night), /cannot create events/);
    server = undefined;
    assert.match(await command(COMMAND.schedule, night), /set its time zone/);
});

test('the recap counts watch time and pauses once, and trusts no emoji counts', () => {
    const room = (playback, changes) => ({ playback, mediaRevision: 0, endedAt: null, ...changes });
    const paused = initialPlayback(0, 0);
    const playing = nextPlayback(paused, { kind: 'play', position: 0 }, 1000, 'ana');
    const stopped = nextPlayback(playing, { kind: 'pause', position: 0 }, 601750, 'sam');
    const ended = room(playing, { endedAt: stamp(3601750) });
    assert.equal(playedBefore(room(paused), room(playing)), 0);
    assert.equal(playedBefore(room(playing), room(stopped)), 600000);
    assert.equal(playedBefore(room(stopped), room(stopped, { endedAt: stamp(9e9) })), 0);
    assert.equal(playedBefore(room(playing), ended), 3600000);
    assert.equal(playedBefore(room(playing), room(playing)), 0);
    assert.equal(playedBefore(room(playing), room(playing, { endedAt: stamp(1e12) })), constants.RECAP.maxStretchMs);

    const pause = { id: changeId(room(stopped)), playedMs: 600000, change: describeChange(room(playing), room(stopped)), name: 'Sam' };
    const recap = [pause, pause].reduce(addToRecap, addTitle(newRecap({ name: 'Dune' }), { name: 'Heat' }));
    assert.equal(recap.playedMs, 600000);
    const summary = summarize(recap, [
        { name: 'Ana', status: 'active', emojis: { '😂': 3, '🔥': 1, '@everyone': 99, '**x**🔥': 99 } },
        { name: 'Sam', status: 'active', emojis: { '😂': 2, '🎉': 'many' } },
        { name: 'Gone', status: 'kicked' },
    ]);
    assert.deepEqual(summary, {
        titles: ['Dune', 'Heat'], playedMs: 600000, names: ['Ana', 'Sam'], pauser: { name: 'Sam', count: 1 }, emoji: { emoji: '😂', count: 5 },
    });
    assert.deepEqual(recapCard(summary).embeds[0].fields.map(({ value }) => value), ['10 min', 'Ana, Sam', '⏸️ Sam (1)', '😂 × 5']);
    assert.equal(summarize(newRecap({ name: 'Dune' }), []), null, 'too short to mention');
});

test('only people who reported recently count as watching, the host first', () => {
    const now = 1_000_000;
    const member = (uid, name, ago, status = 'active') => ({ uid, name, status, lastSeen: ago === null ? null : stamp(now - ago) });
    assert.deepEqual(watching({ host: 'h' }, [
        member('g', 'Guest', 60000), member('h', 'Host', 10000), member('old', 'Old', 200000), member('k', 'Kicked', 0, 'kicked'), member('n', 'New', null),
    ], now), ['Host', 'Guest']);
});

test('the bot links apps, shares parties and follows them', {
    skip: process.env.PARTY_FIREBASE_EMULATOR !== '1' && 'needs the Firestore emulator',
}, async () => {
    process.env.FIRESTORE_EMULATOR_HOST ??= `${PARTY.emulator.host}:${PARTY.emulator.firestorePort}`;
    const { deleteApp, initializeApp } = load('firebase-admin/app');
    const { Timestamp, getFirestore } = load('firebase-admin/firestore');
    const { followRoom, linkApp, shareParty } = load('./sharing');
    const app = initializeApp({ projectId: PARTY.emulator.projectId }, 'bot-test');
    const database = getFirestore(app);
    const now = Date.now();
    const suffix = String(now);
    const guildId = `guild-${suffix}`;
    const uid = `host-${suffix}`;
    const code = Array.from(suffix.slice(-8), (digit) => PARTY.codeAlphabet[Number(digit)]).join('');

    const calls = [];
    let gone = null;
    const bot = {
        getGuild: async () => ({ name: 'Movie club' }),
        getMember: async () => { if (gone === 'member') throw new DiscordError(404, 10007); },
        sendMessage: async (channel, message) => {
            if (gone === 'channel') throw new DiscordError(403, DISCORD_ERROR.missingAccess);
            calls.push(['send', channel, message]);
            return { id: 'message' };
        },
        editMessage: async (channel, id, message) => { calls.push(['edit', channel, id, message]); },
    };
    const fails = (reason) => (failure) => failure.reason === reason;
    const allowed = PERMISSION.viewChannel | PERMISSION.sendMessages | PERMISSION.embedLinks;
    const interaction = (name, changes) => ({
        data: { name }, guild_id: guildId, channel_id: 'channel', app_permissions: String(allowed),
        member: { user: { id: '42' }, permissions: String(PERMISSION.manageGuild) }, ...changes,
    });
    const command = (name, changes, at = now) => runCommand(database, interaction(name, changes), at);

    try {
        // Setting up needs permission from both sides, and comes before connecting.
        assert.match((await command(COMMAND.connect)).content, /\/setup/);
        assert.match((await command(COMMAND.setup, { member: { user: { id: '9' }, permissions: '0' } })).content, /manage this server/);
        assert.match((await command(COMMAND.setup, { app_permissions: '0' })).content, /cannot post here/);
        assert.match((await command(COMMAND.setup)).content, /Done/);
        assert.match((await command(COMMAND.party)).content, /No party is open/);
        assert.match((await runCommand(database, { data: { name: 'constructor' }, guild_id: guildId, member: {} }, now)).content, /do not know/);
        assert.match((await runCommand(database, { data: { name: COMMAND.party } }, now)).content, /in a server/);

        const invite = (await command(COMMAND.connect)).content.match(/`(\w{8})`/)[1];
        assert.equal(validCode(invite), true);
        await assert.rejects(linkApp(database, bot, uid, invite, now + constants.BOT.inviteMs + 1), fails(PROBLEM.badCode));
        assert.deepEqual(await linkApp(database, bot, uid, invite, now), { server: 'Movie club' });
        await assert.rejects(linkApp(database, bot, 'thief', invite, now), fails(PROBLEM.badCode));
        await assert.rejects(linkApp(database, bot, uid, { evil: true }, now), fails(PROBLEM.badCode));

        await assert.rejects(shareParty(database, bot, uid, code, now), fails(PROBLEM.noParty));
        const reference = database.collection(PARTY.root).doc(code);
        const playing = nextPlayback(initialPlayback(0, now - 20000), { kind: 'play', position: 0 }, now - 10000, uid);
        // An unknown id keeps this test away from the network.
        const media = { type: 'movie', id: 'local:1', videoId: 'local:1' };
        const room = { host: uid, media: null, mediaRevision: 0, createdAt: Timestamp.fromMillis(now), endedAt: null, playback: playing };
        await reference.set(room);
        await assert.rejects(shareParty(database, bot, uid, code, now), fails(PROBLEM.noParty), 'only members may share');
        await reference.collection(PARTY.members).doc(uid).set({ name: 'Ana', status: 'active', lastSeen: Timestamp.fromMillis(now) });
        await assert.rejects(shareParty(database, bot, uid, code, now), fails(PROBLEM.noTitle));
        await reference.update({ media });
        await assert.rejects(shareParty(database, bot, 'stranger', code, now), fails(PROBLEM.notLinked));

        await shareParty(database, bot, uid, code, now);
        assert.equal(calls.length, 1);
        assert.equal(calls[0][1], 'channel');
        await assert.rejects(shareParty(database, bot, uid, code, now + 1000), fails(PROBLEM.tooSoon));
        assert.equal(calls.length, 1);

        const paused = nextPlayback(playing, { kind: 'pause', position: 0 }, now, uid);
        await followRoom(database, bot, code, { ...room, media }, { ...room, media, playback: paused });
        await followRoom(database, bot, code, { ...room, media }, { ...room, media, playback: paused });
        await reference.update({ playback: paused });
        assert.equal(calls.length, 1, 'a pause does not edit the message');
        const history = (await command(COMMAND.history)).content;
        assert.equal(history.split('\n').length, 1);
        assert.match(history, /Ana paused at 0:10/);
        const card = await command(COMMAND.party, {}, now + 1000);
        assert.match(card.embeds[0].description, /Paused at 0:10/);
        assert.equal(card.embeds[0].fields[0].value, 'Ana');

        // Another server must not see this party.
        assert.match((await command(COMMAND.party, { guild_id: `other-${suffix}` })).content, /No party is open/);

        // Only connected people in this party can put text on the screen, one text at a time.
        const showText = (userId, message, at) => command(COMMAND.text, {
            data: { name: COMMAND.text, options: [{ name: 'message', value: message }, { name: 'style', value: TEXT_STYLE.epic }] },
            member: { nick: 'Ana', user: { id: userId }, permissions: '0' },
        }, at);
        assert.match((await showText('7', 'Hello', now)).content, /Only people in this party/);
        assert.match((await showText('42', ' \n ', now)).content, /Type a text/);
        assert.match((await showText('42', 'Hello', now)).content, /on the screen\.$/);
        const { screenText } = (await reference.get()).data();
        assert.deepEqual(screenText, { text: 'Hello', style: TEXT_STYLE.epic, seconds: 4, sender: 'Ana', at: now });
        assert.equal(validScreenText(screenText), true);
        assert.match((await showText('42', 'Again', now + 4000)).content, /still on the screen/);
        assert.match((await showText('42', 'Again', now + 4600)).content, /on the screen\.$/);
        await reference.collection(PARTY.members).doc(uid).update({ status: 'kicked' });
        assert.match((await showText('42', 'Back', now + 20000)).content, /Only people in this party/);
        await reference.collection(PARTY.members).doc(uid).update({ status: 'active' });

        gone = 'channel';
        await assert.rejects(shareParty(database, bot, uid, code, now + 60000), fails(PROBLEM.noAccess));
        gone = 'member';
        await assert.rejects(shareParty(database, bot, uid, code, now + 120000), fails(PROBLEM.notLinked));
        gone = null;
        await assert.rejects(shareParty(database, bot, uid, code, now + 180000), fails(PROBLEM.notLinked), 'leaving the server removes the link');

        // Ten seconds are too short for a recap, so more playback comes first. Repeated events post it once.
        const replayed = nextPlayback(paused, { kind: 'play', position: 9250 }, now, uid);
        const endedAt = Timestamp.fromMillis(now + 120000);
        await reference.update({ endedAt, playback: replayed });
        const end = () => followRoom(database, bot, code, { ...room, media, playback: replayed }, { ...room, media, playback: replayed, endedAt });
        const before = calls.length;
        await end();
        await end();
        const recaps = calls.slice(before).filter(([kind]) => kind === 'send');
        assert.equal(recaps.length, 1);
        assert.match(JSON.stringify(recaps[0][2]), /Party recap.*2 min.*Ana \(1\)/);
        assert.equal(calls.at(-1)[0], 'edit');
        assert.deepEqual(calls.at(-1)[3].components, []);
        assert.match((await command(COMMAND.party)).content, /No party is open/);
    } finally {
        await Promise.all([
            database.recursiveDelete(database.collection(PARTY.root).doc(code)),
            database.collection(STORE.servers).doc(guildId).delete(),
            database.collection(STORE.parties).doc(code).delete(),
            database.collection(STORE.links).doc(uid).delete(),
        ]);
        await deleteApp(app);
    }
});
