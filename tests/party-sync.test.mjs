import assert from 'node:assert/strict';
import test from 'node:test';
import {
    addRecentEmoji, canTakeOver, countdownAt, cutDifference, formatLength, needsReadyCheck, notReady, openReadyCheck, parseRecentEmojis,
    guestOnline, guestPlaybackAction, heartbeatDue, hostOnline, initialPlayback, memberPlaybackIntent, nextPlayback, pausedForTalk, resumeNotice,
    PARTY, STATUS, pointAt, positionAt, validCode, validReaction, partyCode, COMMAND, MEMBER, NO_PERMISSIONS, NOTICE, REACTION,
} from '../src/party/model.ts';
import { PHOTO } from '../src/party/photo.ts';
import {
    BALL, MOTION, SNOW, ballPosition, claimSlot, depthAt, findHit, findSupport, isGone, isResting, isWinter, knock, plough, scoop,
    stackAbove, toss, touching,
} from '../src/party/snow/model.ts';
import {
    TEXT, TEXT_STYLE, TIMING, cleanScreenText, isFresh, pieceDelays, screenBusy, splitText, textDirection, validScreenText,
} from '../src/party/text/model.ts';
import { findUpdate } from '../src/party/update/model.ts';
import {
    DEFAULT_OVERLAY, LOOK, POSITIONS, parseOverlaySettings, positionOf, snapPlace, trackSpeakers, visiblePeople,
} from '../src/party/voice/overlayModel.ts';
import {
    DEFAULT_VOICE, VOICE, VOICE_STATE, fadeVolume, followConversation, newTrack, parseVoiceSettings, parseVoiceStatus, speakingFor, trackVoice,
} from '../src/party/voice/model.ts';

const snowball =(changes = {}) => ({
    motion: MOTION.drop, x: 500, y: 20, radius: 20, targetX: 0, targetY: 0, on: null, at: 0, seed: 1, ...changes,
});
const totalSnow = (columns, now) => Array.from({ length: SNOW.columns }, (_, index) => depthAt(columns, index, now)).reduce((sum, depth) => sum + depth, 0);

test('pushed snow piles up without being lost, and cleared snow returns', () => {
    const pushed = plough({}, 200, 600, 0);
    assert.ok(Math.abs(totalSnow(pushed, 0) - totalSnow({}, 0)) < 1e-6);
    assert.ok(depthAt(pushed, 30, 0) > depthAt({}, 30, 0));
    assert.ok(depthAt(pushed, 15, 0) < depthAt({}, 15, 0));
    assert.equal(depthAt(pushed, 15, SNOW.regrowMsPerUnit * SNOW.maxDepth), depthAt({}, 15, 0));
    let heap = {};
    for (let index = 0; index < 200; index++) heap = plough(heap, 0, SNOW.width, 0);
    Object.values(heap).forEach(({ depth }) => assert.ok(depth >= 0 && depth <= SNOW.maxDepth + 1e-6));
});

test('rolling through snow grows a ball up to its limit', () => {
    let rolled = { columns: {}, radius: BALL.minRadius };
    for (let x = 0; x <= SNOW.width; x += 10) {
        const next = scoop(rolled.columns, x, rolled.radius, 0);
        assert.ok(next.radius >= rolled.radius && next.radius <= BALL.maxRadius);
        rolled = next;
    }
    assert.ok(rolled.radius > BALL.minRadius * 2);
});

test('stacked balls form a snowman that moves together, up to three high', () => {
    const balls = [snowball({ radius: 30 }), snowball({ y: 200, on: 0 }), snowball({ y: 300, x: 510 }), snowball({ y: 400 }), ...Array(12).fill(null)];
    assert.deepEqual(stackAbove(balls, 0), [1]);
    // The snowman has strolled away from where it was built, so aim at where it is now.
    const { x } = ballPosition(balls, 1, 5000);
    assert.equal(findSupport(balls, 2, { x, y: 300 }, 5000), 1);
    balls[2] = { ...balls[2], on: 1 };
    assert.deepEqual(stackAbove(balls, 0), [1, 2]);
    assert.equal(findSupport(balls, 3, { x, y: 400 }, 5000), null);
    const [base, body, head] = [0, 1, 2].map((slot) => ballPosition(balls, slot, 9000));
    assert.notEqual(base.x, 500);
    assert.equal(body.x, base.x);
    assert.equal(head.x, base.x);
    assert.ok(head.y > body.y && body.y > base.y);
    // A ball that loses both its base and its head lies still.
    balls[0] = { ...balls[0], motion: MOTION.thrown };
    balls[2] = null;
    assert.equal(ballPosition(balls, 1, 9000).x, 500);
    const loop = [snowball({ on: 1 }), snowball({ on: 0 }), ...Array(14).fill(null)];
    assert.ok(Number.isFinite(ballPosition(loop, 0, 5000).y));
});

test('a sideways toss stays on the bar, knocks down a snowman and leaves what it did not reach', () => {
    const bounced = toss(snowball({ x: 900 }), { x: 5, y: 0 }, 0);
    for (let now = 0; now < 5000; now += 50) {
        const { x, y } = ballPosition([bounced], 0, now);
        assert.ok(x >= bounced.radius && x <= SNOW.width - bounced.radius && y >= bounced.radius);
    }
    assert.equal(isResting(bounced, 0), false);
    assert.equal(isResting(bounced, 5000), true);

    const time = 1000;
    const scene = (y) => [snowball({ radius: 30, x: 500, at: time }), snowball({ y: 60, on: 0 }), snowball({ y: 90, on: 1 }),
        toss(snowball({ x: 300, y }), { x: 1.5, y: 0 }, time), ...Array(12).fill(null)];
    const low = scene(20);
    const hit = findHit(low, 3, time, time + 2000, new Set([3]));
    assert.ok(hit && hit.velocityX > 0);
    assert.equal(findHit(low, 3, time, time + 2000, new Set([0, 1, 2, 3])), null);
    assert.equal(findHit([snowball({ motion: MOTION.held, x: 400 }), ...low.slice(3)], 1, time, time + 300, new Set([1])), null);

    const beheaded = scene(110);
    const headshot = findHit(beheaded, 3, time, time + 2000, new Set([3]));
    assert.equal(headshot.slot, 2);
    const changes = new Map(knock(beheaded, 3, headshot));
    assert.deepEqual([...changes.keys()].sort(), [2, 3]);
    assert.equal(changes.get(2).on, null);
    const after = beheaded.map((ball, slot) => changes.get(slot) ?? ball);
    assert.deepEqual(stackAbove(after, 0), [1]);
    assert.ok(ballPosition(after, 2, headshot.at + 3000).x > ballPosition(beheaded, 2, headshot.at).x);
    assert.ok(touching(after, 1, headshot.at).has(0));
});

test('snow appears from December to February only', () => {
    const winter = Array.from({ length: 12 }, (_, month) => month).filter((month) => isWinter(new Date(2026, month, 15)));
    assert.deepEqual(winter, [0, 1, 11]);
});

test('snowball slots are reused after a splat melts', () => {
    const thrown = snowball({ motion: MOTION.thrown });
    const melted = BALL.flightMs + BALL.splatMs + 1;
    assert.equal(isGone(thrown, melted - 1), false);
    assert.equal(isGone(thrown, melted), true);
    const full = Array.from({ length: SNOW.slots }, (_, index) => snowball({ at: index === 6 ? -1 : index }));
    assert.equal(claimSlot(full, 100), 6);
    assert.equal(claimSlot(full.map((ball) => ({ ...ball, motion: MOTION.held })), 100), null);
});

test('guests report less often than the host and stay online between reports', () => {
    const seen = { lastSeen: 1000 };
    assert.equal(hostOnline(seen, 1000 + PARTY.hostTimeoutMs), false);
    assert.equal(guestOnline(seen, 1000 + PARTY.hostTimeoutMs), true);
    assert.equal(guestOnline(seen, 1000 + PARTY.guestTimeoutMs), false);
    assert.equal(guestOnline({ lastSeen: null }, 1000), false);
    assert.ok(heartbeatDue(true, PARTY.hostHeartbeatMs, 0));
    // The timer ticks at the host's pace, so a guest skips most ticks.
    const due = [1, 2, 3, 4].map((tick) => heartbeatDue(false, tick * PARTY.hostHeartbeatMs, 0));
    assert.deepEqual(due, [false, false, false, true]);
    assert.ok(heartbeatDue(false, PARTY.hostHeartbeatMs, PARTY.quietMs));
});

test('reactions accept exactly one emoji, including sequences and flags', () => {
    REACTION.presets.forEach((emoji) => assert.ok(validReaction(emoji), emoji));
    ['❤️', '👍🏽', '👨‍👩‍👧‍👦', '🇪🇬'].forEach((emoji) => assert.ok(validReaction(emoji), emoji));
    ['', 'a', 'lol', '🔥🔥', '🔥 ', '1', '<b>'].forEach((value) => assert.equal(validReaction(value), false, value));
});

test('recent emojis keep the newest six, each once, and ignore damaged storage', () => {
    const recent = [...REACTION.presets].reduce(addRecentEmoji, []);
    assert.deepEqual(recent, [...REACTION.presets].reverse().slice(0, REACTION.recentLimit));
    assert.deepEqual(addRecentEmoji(['🔥', '🎉'], '🎉'), ['🎉', '🔥']);
    assert.deepEqual(parseRecentEmojis(['🔥', 'text', 5, null, '🔥']), ['🔥']);
    assert.deepEqual(parseRecentEmojis(null), []);
});

test('every text style comes in before it leaves and is gone in time', () => {
    Object.values(TEXT_STYLE).forEach((style) => TEXT.secondChoices.forEach((seconds) => [0, 0.5, 1].forEach((order) => {
        const { inDelay, outDelay } = pieceDelays(style, seconds, order);
        assert.ok(inDelay >= 0 && inDelay + TIMING[style].inMs < outDelay || style === TEXT_STYLE.crawl, `${style} ${seconds}`);
        assert.ok(outDelay + TIMING[style].outMs <= seconds * 1000, `${style} ${seconds}`);
    })));
    assert.ok(pieceDelays(TEXT_STYLE.typewriter, 4, 1).outDelay < pieceDelays(TEXT_STYLE.typewriter, 4, 0).outDelay);
});

test('texts split into letters, but joined scripts and emojis stay whole', () => {
    const words = splitText('Hi 👨‍👩‍👧‍👦 مرحبا');
    assert.deepEqual(words.map((pieces) => pieces.map(({ value }) => value)), [['H', 'i'], ['👨‍👩‍👧‍👦'], ['مرحبا']]);
    assert.deepEqual(words.flat().map(({ emoji }) => emoji), [false, false, true, false]);
    assert.deepEqual([words[0][0].offset, words[0][1].offset, words[0][0].order, words[2][0].order], [-0.5, 0.5, 0, 1]);
    assert.equal(splitText('A')[0][0].order, 0);
    assert.equal(textDirection('«مرحبا» Ana'), 'rtl');
    assert.equal(textDirection('Ana مرحبا'), 'ltr');
});

test('a ready check lasts until playback changes, and the start counts down for everyone', () => {
    const paused = initialPlayback(0, 1000);
    const readyCheck = { at: 2000, mediaRevision: 1, revision: 0 };
    const room = { readyCheck, mediaRevision: 1, playback: paused };
    assert.equal(openReadyCheck(room), readyCheck);
    assert.equal(openReadyCheck({ ...room, mediaRevision: 2 }), null);
    assert.equal(openReadyCheck({ ...room, readyCheck: null }), null);
    const started = nextPlayback(paused, { kind: COMMAND.play, position: 0, countdown: true }, 5000, 'host');
    assert.equal(openReadyCheck({ ...room, playback: started }), null);
    const start = 5000 + PARTY.countdownLeadMs;
    assert.equal(started.target.at, start);
    assert.deepEqual([5000, start - 2500, start - 1500, start - 1, start].map((now) => countdownAt(started, now)), [3, 3, 2, 1, null]);
    assert.equal(pointAt(started, start - 1).playing, false);
    assert.equal(countdownAt(nextPlayback(paused, { kind: COMMAND.play, position: 0 }, 5000), 5100), null);
});

test('a guest may take over only from a host who has been silent for a minute', () => {
    const host = { lastSeen: 1000 };
    assert.equal(canTakeOver(host, 1000 + PARTY.takeOverMs), false);
    assert.equal(canTakeOver(host, 1001 + PARTY.takeOverMs), true);
    assert.equal(canTakeOver(host, 1001 + PARTY.takeOverMs, 50000), false);
    assert.equal(canTakeOver({ lastSeen: null }, 1e9), false);
    // A new host counts as online before its first report as host.
    assert.equal(hostOnline(host, 100000, 99000), true);
    assert.equal(hostOnline(undefined, 100000, 99000), false);
});

test('another cut is noticed only for the same title and a real difference', () => {
    const video = (duration, mediaRevision = 2) => ({ mediaRevision, duration });
    assert.equal(cutDifference(video(5400000), video(5398000), 2), null);
    assert.equal(cutDifference(video(5530000), video(5400000), 2), 130000);
    assert.equal(cutDifference(video(5530000, 1), video(5400000), 2), null);
    assert.equal(cutDifference(undefined, video(5400000), 2), null);
    assert.equal(formatLength(-130000), '2:10');
});

test('a ready check waits for online guests only, and only before the first start', () => {
    const now = 1_000_000;
    const member = (lastSeen, ready, status = MEMBER.active) => ({ status, lastSeen, ready });
    const check = { at: 5, mediaRevision: 0, revision: 0 };
    const members = { host: member(now), yes: member(now, 5), late: member(now, 4), gone: member(0), kicked: member(now, 0, MEMBER.kicked) };
    assert.deepEqual(notReady(members, 'host', check, now), ['late']);
    const room = { host: 'host', playback: initialPlayback(0, 0) };
    assert.equal(needsReadyCheck(room, members, now), true);
    assert.equal(needsReadyCheck(room, { host: member(now), gone: member(0) }, now), false);
    assert.equal(needsReadyCheck({ ...room, playback: nextPlayback(room.playback, { kind: COMMAND.pause, position: 0 }, now) }, members, now), false);
});

test('texts from the player are one clean line, one at a time', () => {
    assert.equal(cleanScreenText('  hi\n\u202Ethere '), 'hi there');
    assert.equal(Array.from(cleanScreenText('🔥'.repeat(200))).length, 80);
    const last = { text: 'Run', sender: '', style: TEXT_STYLE.epic, seconds: 3, at: 1000 };
    assert.equal(screenBusy(last, 4400), true);
    assert.equal(screenBusy(last, 4500), false);
    assert.equal(screenBusy(undefined, 0), false);
});

test('only a newer published app counts as an update', async () => {
    const answer = (status, version) => async (address) => {
        assert.match(address, /\/b\/demo\.firebasestorage\.app\/o\/releases%2FStremio-Party-Windows\.zip$/);
        return { ok: status === 200, status, json: async () => ({ metadata: { version } }) };
    };
    assert.equal((await findUpdate('demo', 2, answer(200, '3'))).version, 3);
    assert.equal(await findUpdate('demo', 3, answer(200, '3')), null);
    assert.equal(await findUpdate('demo', 2, answer(200, 'evil')), null);
    assert.equal(await findUpdate('demo', 2, answer(404)), null);
    await assert.rejects(findUpdate('demo', 2, answer(500)));
});

test('a dragged overlay snaps to edges and the middle', () => {
    assert.deepEqual(snapPlace({ x: 0.02, y: 0.53 }), { x: 0, y: 0.5 });
    assert.deepEqual(snapPlace({ x: 0.2, y: 0.97 }), { x: 0.2, y: 1 });
});

test('only complete and recent texts are shown', () => {
    const screenText = { text: 'Run', sender: 'Ana', style: TEXT_STYLE.epic, seconds: 4, at: 1000 };
    assert.equal(validScreenText(screenText), true);
    [{ text: '' }, { text: 'a'.repeat(TEXT.maxLength + 1) }, { sender: null }, { style: 'toString' }, { seconds: 60 }, { at: NaN }]
        .forEach((change) => assert.equal(validScreenText({ ...screenText, ...change }), false, JSON.stringify(change)));
    assert.equal(isFresh(screenText, 1000 + TEXT.freshMs - 1), true);
    assert.equal(isFresh(screenText, 1000 + TEXT.freshMs), false);
});

test('scheduled play and pause retain the same media position across delayed deliveries', () => {
    const initial = initialPlayback(10000, 1000);
    const playing = nextPlayback(initial, { kind: 'play', position: 10000 }, 2000);
    const start = 2000 + PARTY.commandLeadMs;
    assert.equal(pointAt(playing, start - 1).playing, false);
    assert.equal(positionAt(pointAt(playing, start + 300), start + 300), 10300);
    const paused = nextPlayback(playing, { kind: 'pause', position: 0 }, start + 5000);
    const pause = start + 5000 + PARTY.commandLeadMs;
    assert.equal(pointAt(paused, pause - 1).playing, true);
    assert.equal(pointAt(paused, pause).playing, false);
    assert.equal(positionAt(pointAt(paused, pause + 800), pause + 800), 10000 + 5000 + PARTY.commandLeadMs);
});

// Replays voice as [from, to] spans against a room that obeys each action, unless a person takes over.
const replayTalk = (spans, until, { settings = {}, people = {} } = {}) => {
    const actions = [];
    let playback = { playing: true, pausedForTalk: false };
    let conversation = { track: newTrack(0), handled: false };
    for (let now = VOICE.pollMs; now <= until; now += VOICE.pollMs) {
        if (people[now]) playback = people[now];
        const heard = spans.some(([from, to]) => now >= from && now <= to);
        const next = followConversation({ ...conversation, track: trackVoice(conversation.track, heard, now) }, playback, { ...DEFAULT_VOICE, ...settings }, now);
        conversation = next.conversation;
        if (next.action === 'pause') {
            conversation.handled = true;
            playback = { playing: false, pausedForTalk: true };
        } else if (next.action === 'resume') {
            playback = { playing: true, pausedForTalk: false };
        }
        if (next.action) actions.push([next.action, now]);
    }
    return actions;
};

test('talk pauses the movie once it lasts long enough and resumes after silence', () => {
    assert.deepEqual(replayTalk([[4000, 12000]], 20000), [['pause', 9000], ['resume', 15000]]);
    // Gaps between words count as the same talk. Longer gaps start again.
    assert.deepEqual(replayTalk([[4000, 6000], [6800, 12000]], 20000)[0], ['pause', 9000]);
    assert.deepEqual(replayTalk([[4000, 7000], [8400, 11400]], 20000), []);
    assert.deepEqual(replayTalk([[4000, 12000]], 20000, { settings: { resume: false } }), [['pause', 9000]]);
});

test('pressing play or pause overrides talk detection until the conversation ends', () => {
    const playing = { playing: true, pausedForTalk: false };
    const paused = { playing: false, pausedForTalk: false };
    assert.deepEqual(replayTalk([[4000, 20000]], 26000, { people: { 10000: playing } }), [['pause', 9000]]);
    assert.deepEqual(replayTalk([[4000, 20000]], 26000, { people: { 6000: paused } }), []);
    assert.deepEqual(replayTalk([[4000, 20000]], 26000, { people: { 6000: paused, 7000: playing } }), []);
    assert.deepEqual(replayTalk([[4000, 12000], [16000, 22000]], 22000, { people: { 10000: playing } }), [['pause', 9000], ['pause', 21000]]);
});

test('volume lowers for speech but not for a single short sound, and always fades back fully', () => {
    let track = trackVoice(newTrack(0), true, 5000);
    assert.ok(speakingFor(track, 5000) < VOICE.attackMs);
    track = trackVoice(trackVoice(track, true, 5200), true, 5400);
    assert.ok(speakingFor(track, 5400) >= VOICE.attackMs);
    assert.equal(speakingFor(track, 5400 + VOICE.wordGapMs + 1), 0);
    let factor = 1;
    for (let step = 0; step < VOICE.fadeDownMs / VOICE.fadeTickMs; step++) factor = fadeVolume(factor, 0.3);
    assert.equal(factor, 0.3);
    for (let step = 0; step < VOICE.fadeUpMs / VOICE.fadeTickMs; step++) factor = fadeVolume(factor, 1);
    assert.equal(factor, 1);
});

test('stored voice settings and launcher status are validated', () => {
    assert.deepEqual(parseVoiceSettings(null), DEFAULT_VOICE);
    assert.deepEqual(parseVoiceSettings({ volume: 999, pauseAfterSeconds: 'x', pause: true }), { ...DEFAULT_VOICE, pause: true });
    const sam = { id: '1', name: 'Sam', avatar: 'a'.repeat(32), speaking: true };
    const status = { state: VOICE_STATE.connected, others: true, self: false, people: [sam] };
    assert.deepEqual(parseVoiceStatus(status), status);
    // An older launcher sends no people. Anything that could change the picture's address is dropped.
    assert.deepEqual(parseVoiceStatus({ ...status, people: undefined }).people, []);
    assert.deepEqual(parseVoiceStatus({ ...status, people: [{ ...sam, id: '../1' }, null, { ...sam, avatar: '../x' }] }).people, [{ ...sam, avatar: null }]);
    assert.equal(parseVoiceStatus({ ...status, others: 1 }), null);
    assert.equal(parseVoiceStatus({ ...status, state: 'unknown' }), null);
});

test('a pause for talk keeps the shared position, survives seeking and ends with play or pause', () => {
    const playing = nextPlayback(initialPlayback(2000, 1000), { kind: COMMAND.play, position: 2000 }, 1000, 'host');
    const talk = nextPlayback(playing, { kind: COMMAND.talk, position: 0, speaker: 'Sam' }, 4000, 'host');
    assert.deepEqual(talk.target, nextPlayback(playing, { kind: COMMAND.pause, position: 0 }, 4000).target);
    assert.equal(talk.autoResume, false);
    assert.equal(talk.by, 'host');
    const sought = nextPlayback(talk, { kind: COMMAND.seek, position: 9000 }, 6000, 'guest');
    assert.ok(pausedForTalk(sought));
    assert.equal(sought.talk.speaker, 'Sam');
    assert.equal(sought.autoResume, false);
    const resumed = nextPlayback(sought, { kind: COMMAND.play, position: 9000 }, 8000, 'host');
    assert.equal(pausedForTalk(resumed), false);
    assert.equal(pausedForTalk(nextPlayback(sought, { kind: COMMAND.pause, position: 9000 }, 8000)), false);
    // Firestore rejects undefined values.
    assert.equal(Object.values(resumed).includes(undefined), false);
    assert.equal('by' in nextPlayback(playing, { kind: COMMAND.pause, position: 0 }, 4000), false);

    assert.equal(resumeNotice(sought, resumed), NOTICE.talkEnded);
    const paused = nextPlayback(playing, { kind: COMMAND.pause, position: 0 }, 4000);
    assert.equal(resumeNotice(paused, nextPlayback(paused, { kind: COMMAND.play, position: 5000 }, 6000)), NOTICE.resumed);
    assert.equal(resumeNotice(playing, paused), null);
    assert.equal(resumeNotice(initialPlayback(0, 0), playing), null);
});

test('stored overlay settings are validated and a dragged overlay has no named position', () => {
    assert.deepEqual(parseOverlaySettings(null), DEFAULT_OVERLAY);
    assert.deepEqual(parseOverlaySettings({ size: 9999, x: -3, y: '1', look: 'huge', hideAfterSeconds: 7 }), { ...DEFAULT_OVERLAY, size: 220 });
    const chosen = { enabled: false, x: 0.3, y: 1, size: 80, opacity: 50, look: LOOK.compact, everyone: true, hideAfterSeconds: 0 };
    assert.deepEqual(parseOverlaySettings(chosen), chosen);
    assert.equal(positionOf(POSITIONS.bottomRight), 'bottomRight');
    assert.equal(positionOf(chosen), null);
});

test('the overlay follows talk, silence and who is in the call', () => {
    const sam = { id: '1', name: 'Sam', avatar: null, speaking: true };
    const alex = { id: '2', name: 'Alex', avatar: null, speaking: false };
    const quiet = [{ ...sam, speaking: false }, alex];
    const talking = { everyone: false, hideAfterSeconds: 2 };
    let spokeAt = trackSpeakers(new Map(), [sam, alex], 1000);
    assert.deepEqual(visiblePeople([sam, alex], spokeAt, talking, 1000), [sam]);
    spokeAt = trackSpeakers(spokeAt, quiet, 2900);
    assert.equal(visiblePeople(quiet, spokeAt, talking, 2900).length, 1);
    assert.equal(visiblePeople(quiet, spokeAt, talking, 3000).length, 0);
    assert.equal(visiblePeople(quiet, spokeAt, { ...talking, everyone: true }, 2900).length, 2);
    assert.equal(visiblePeople(quiet, spokeAt, { ...talking, everyone: true }, 3000).length, 0);
    assert.equal(visiblePeople(quiet, new Map(), { everyone: true, hideAfterSeconds: 0 }, 9000).length, 2);
    assert.equal(trackSpeakers(spokeAt, [alex], 3000).size, 0);
});

test('host buffering holds the room and a seek while playing prepares a shared restart', () => {
    const playing = nextPlayback(initialPlayback(2000, 1000), { kind: 'play', position: 2000 }, 1000);
    const buffering = nextPlayback(playing, { kind: 'buffer', position: 4000 }, 4000);
    assert.equal(positionAt(pointAt(buffering, 9000), 9000), 4000);
    assert.equal(buffering.autoResume, true);
    const seeking = nextPlayback(playing, { kind: 'seek', position: 12000 }, 4000);
    assert.equal(pointAt(seeking, seeking.target.at - 1).playing, true);
    assert.equal(pointAt(seeking, seeking.target.at).position, 12000);
    assert.equal(seeking.autoResume, true);
    assert.equal(nextPlayback(buffering, { kind: 'pause', position: 4000 }, 4000).autoResume, false);
});

test('a guest loads normally before the first frame and keeps playback requested while buffering', () => {
    const point = { position: 30000, playing: true, at: 1000 };
    const state = { loaded: false, time: 0, duration: 90000, paused: false, buffering: true };
    assert.deepEqual(guestPlaybackAction(state, point, 1000, true), { status: STATUS.loading });
    assert.deepEqual(guestPlaybackAction(state, { ...point, playing: false }, 1000, true), { status: STATUS.loading });

    const buffering = guestPlaybackAction({ ...state, loaded: true, paused: true }, point, 1000, true);
    assert.deepEqual(buffering, { status: STATUS.buffering, paused: false });
    const ready = { ...state, loaded: true, buffering: false };
    assert.deepEqual(guestPlaybackAction(ready, point, 1000, true), { status: STATUS.syncing, paused: undefined, seekTo: 30000 });
    assert.equal(guestPlaybackAction(ready, point, 1000, false).seekTo, undefined);
    assert.equal(guestPlaybackAction({ ...ready, time: 29600 }, point, 1000, true).seekTo, undefined);
    assert.equal(guestPlaybackAction({ ...ready, time: 30000 }, { ...point, playing: false }, 1000, true).paused, true);
});

test('Firestore enforces invite membership, independent playback grants and room transitions', {
    skip: process.env.PARTY_FIREBASE_EMULATOR !== '1',
}, async () => {
    const { initializeApp, deleteApp } = await import('firebase/app');
    const { getAuth, connectAuthEmulator, signInAnonymously } = await import('firebase/auth');
    const {
        getFirestore, connectFirestoreEmulator, doc, getDocFromServer, onSnapshot, serverTimestamp,
        setDoc, updateDoc, deleteDoc, writeBatch,
    } = await import('firebase/firestore');
    const { host, authPort, firestorePort, projectId } = PARTY.emulator;
    const apps = [];
    const connect = async (name, signedIn = true) => {
        const app = initializeApp({ projectId, apiKey: projectId }, name);
        apps.push(app);
        const db = getFirestore(app);
        connectFirestoreEmulator(db, host, firestorePort);
        if (!signedIn) return { db };
        const auth = getAuth(app);
        connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
        const { user } = await signInAnonymously(auth);
        return { db, uid: user.uid };
    };
    const code = partyCode();
    assert.ok(validCode(code));
    const room = ({ db }) => doc(db, PARTY.root, code);
    const membership = (client, uid = client.uid) => doc(room(client), PARTY.members, uid);
    // Rules must decide. Running out of the 1000 expressions Firestore allows would refuse similar valid requests too.
    const denied = (operation, reason) => assert.rejects(operation, (failure) => {
        assert.equal(failure.code, 'permission-denied');
        assert.doesNotMatch(failure.message, /maximum of 1000 expressions/);
        return true;
    }, reason);
    const newMember = (name) => ({ name, status: MEMBER.active, permissions: NO_PERMISSIONS, lastSeen: null, heartbeatId: null });
    const playback = initialPlayback(0, Date.now());
    const episode = { type: 'series', id: 'tt0000001', videoId: 'tt0000001:1:2' };
    let unsubscribe;

    try {
        const [owner, guest, visitor] = await Promise.all([connect('host'), connect('guest'), connect('visitor', false)]);
        const batch = writeBatch(owner.db);
        batch.set(room(owner), {
            host: owner.uid, media: null, mediaRevision: 0, bufferSeconds: PARTY.defaultBufferSeconds,
            createdAt: serverTimestamp(), endedAt: null, playback,
        });
        batch.set(membership(owner), newMember('Host'));
        await batch.commit();

        await denied(getDocFromServer(room(visitor)));
        await denied(getDocFromServer(room(guest)));
        await denied(setDoc(membership(guest), { ...newMember('Guest'), permissions: { ...NO_PERMISSIONS, seek: true } }));
        await setDoc(membership(guest), newMember('Guest'));
        assert.equal((await getDocFromServer(room(guest))).data().media, null);
        await updateDoc(membership(guest), { name: 'Sam' });
        assert.equal((await getDocFromServer(membership(owner, guest.uid))).data().name, 'Sam');

        const reaction = (emoji) => ({ reaction: { emoji, at: serverTimestamp() } });
        await denied(updateDoc(membership(guest), reaction('hello')));
        await denied(updateDoc(membership(guest), reaction('🔥'.repeat(REACTION.maxLength + 1))));
        await denied(updateDoc(membership(guest), { reaction: { emoji: '🔥', at: Date.now() } }));
        await denied(updateDoc(membership(owner, guest.uid), reaction('🔥')));
        await updateDoc(membership(guest), reaction('🔥'));
        await denied(updateDoc(membership(guest), reaction('🎉')));
        assert.equal((await getDocFromServer(membership(owner, guest.uid))).data().reaction.emoji, '🔥');

        const photo = (client, uid = client.uid) => doc(room(client), PHOTO.collection, uid);
        const picture = (length) => ({ image: PHOTO.prefix.padEnd(length, 'A'), at: serverTimestamp() });
        await denied(setDoc(photo(guest, owner.uid), picture(1000)));
        await denied(setDoc(photo(guest), picture(PHOTO.maxLength + 1)));
        await denied(setDoc(photo(guest), { image: 'https://example.com/a.jpg', at: serverTimestamp() }));
        await setDoc(photo(guest), picture(PHOTO.maxLength));
        assert.equal((await getDocFromServer(photo(owner, guest.uid))).data().image.length, PHOTO.maxLength);
        await denied(deleteDoc(photo(owner, guest.uid)));

        const titleChange = new Promise((resolve, reject) => {
            unsubscribe = onSnapshot(room(guest), (snapshot) => {
                if (!snapshot.metadata.fromCache && snapshot.data()?.mediaRevision === 1) resolve(snapshot.data());
            }, reject);
        });
        const change = { media: episode, mediaRevision: 1, playback };
        await denied(updateDoc(room(guest), change));
        await updateDoc(room(owner), change);
        assert.deepEqual((await titleChange).media, episode);
        unsubscribe();
        unsubscribe = undefined;
        await denied(updateDoc(room(owner), { ...change, media: { ...episode, videoId: 'tt0000001:1:3' } }));
        await updateDoc(membership(owner), { lastSeen: serverTimestamp(), heartbeatId: partyCode() });

        const play = () => nextPlayback(playback, { kind: COMMAND.play, position: 0 }, Date.now());
        const seek = (from) => nextPlayback(from, { kind: COMMAND.seek, position: 24000 }, Date.now());
        await denied(updateDoc(room(guest), { playback: play() }));
        await denied(updateDoc(room(guest), { playback: seek(playback) }));
        await denied(updateDoc(room(guest), { bufferSeconds: 5 }));
        const screenText = { text: 'Hi', sender: 'Ana', style: TEXT_STYLE.title, seconds: 3, at: Date.now() };
        await denied(updateDoc(room(guest), { screenText: { ...screenText, sender: 'Sam' } }));
        await denied(updateDoc(room(owner), { screenText }), 'a text carries its author\'s name');
        await denied(updateDoc(membership(guest), 'permissions.text', true));
        await updateDoc(membership(owner, guest.uid), 'permissions.text', true);
        await denied(updateDoc(room(guest), { screenText: { ...screenText, sender: 'Sam', seconds: 60 } }));
        await denied(updateDoc(room(guest), { screenText: { ...screenText, sender: 'Sam', text: 'a\nb' } }));
        await updateDoc(room(guest), { screenText: { ...screenText, sender: 'Sam' } });
        await denied(updateDoc(room(owner), { screenText: { ...screenText, sender: 'Host' } }), 'one text at a time');

        const readyCheck = { at: Date.now(), mediaRevision: 1, revision: 0 };
        await denied(updateDoc(room(guest), { readyCheck }));
        await denied(updateDoc(room(owner), { readyCheck: { ...readyCheck, revision: 9 } }));
        await updateDoc(room(owner), { readyCheck });
        await updateDoc(membership(guest), { ready: readyCheck.at });
        await denied(updateDoc(membership(owner, guest.uid), { ready: 1 }));
        await updateDoc(room(owner), { readyCheck: null });
        await updateDoc(membership(guest), { video: { mediaRevision: 1, duration: 5400000 } });
        await denied(updateDoc(membership(guest), { video: { mediaRevision: 1, duration: -1 } }));
        await denied(updateDoc(membership(guest), 'permissions.playPause', true));

        await updateDoc(membership(owner, guest.uid), 'permissions.playPause', true);
        await denied(updateDoc(room(guest), { playback: seek(playback) }));
        const forgedPlay = play();
        forgedPlay.target.position = 24000;
        await denied(updateDoc(room(guest), { playback: forgedPlay }));
        await denied(updateDoc(room(guest), { playback: { ...play(), by: owner.uid } }));
        await denied(updateDoc(room(guest), { playback: { ...play(), by: guest.uid, talk: { speaker: 'Sam' } } }));
        const playing = { ...play(), by: guest.uid };
        await updateDoc(room(guest), { playback: playing });
        await denied(updateDoc(room(guest), { playback: playing }));
        const talk = (from, speaker) => nextPlayback(from, { kind: COMMAND.talk, position: 24000, speaker }, Date.now(), owner.uid);
        await denied(updateDoc(room(guest), { playback: { ...talk(playing, 'Sam'), by: guest.uid } }));
        const pause = () => nextPlayback(playing, { kind: COMMAND.pause, position: 0 }, Date.now());
        await updateDoc(membership(owner, guest.uid), { permissions: { playPause: false, seek: true } });
        await denied(updateDoc(room(guest), { playback: pause() }));
        const forgedSeek = seek(playing);
        forgedSeek.autoResume = false;
        await denied(updateDoc(room(guest), { playback: forgedSeek }));
        const sought = seek(playing);
        await updateDoc(room(guest), { playback: sought });
        const talking = talk(sought, 'Sam');
        await denied(updateDoc(room(owner), { playback: { ...talking, talk: { speaker: 'Sam', note: 'hello' } } }));
        await updateDoc(room(owner), { playback: talking });
        const soughtInTalk = nextPlayback(talking, { kind: COMMAND.seek, position: 9000 }, Date.now(), guest.uid);
        await denied(updateDoc(room(guest), { playback: { ...soughtInTalk, talk: { speaker: 'Alex' } } }));
        await updateDoc(room(guest), { playback: soughtInTalk });

        // Every command of a guest with every permission, which takes the rules the most steps.
        await updateDoc(membership(owner, guest.uid), { permissions: { playPause: true, seek: true, text: true } });
        let current = nextPlayback(soughtInTalk, { kind: COMMAND.play, position: 9000 }, Date.now(), owner.uid);
        await updateDoc(room(owner), { playback: current });
        for (const kind of [COMMAND.pause, COMMAND.play, COMMAND.seek, COMMAND.pause, COMMAND.seek]) {
            const at = Date.now();
            current = nextPlayback(current, memberPlaybackIntent(current, { kind, position: 60000 }, at), at, guest.uid);
            await updateDoc(room(guest), { playback: current });
        }

        // A guest cannot take over while the host reports. The host can hand over, and get the role back.
        const lead = (uid) => ({ host: uid, hostSince: serverTimestamp() });
        await denied(updateDoc(room(guest), lead(guest.uid)));
        await denied(updateDoc(room(owner), lead('stranger')));
        await updateDoc(room(owner), lead(guest.uid));
        await denied(updateDoc(room(owner), { bufferSeconds: 5 }));
        await denied(updateDoc(room(owner), lead(owner.uid)));
        await updateDoc(room(guest), { bufferSeconds: 5 });
        await updateDoc(room(guest), lead(owner.uid));

        await deleteDoc(membership(guest));
        await denied(getDocFromServer(room(guest)));
        await setDoc(membership(guest), newMember('Sam'));
        assert.equal((await getDocFromServer(room(guest))).data().mediaRevision, 1);
        await updateDoc(membership(owner, guest.uid), { status: MEMBER.kicked });
        await denied(getDocFromServer(room(guest)));
        await denied(getDocFromServer(photo(guest)));
        await denied(setDoc(photo(guest), picture(1000)));
        await deleteDoc(photo(guest));
        await denied(deleteDoc(membership(guest)));
        await denied(setDoc(membership(guest), newMember('Sam')));

        await updateDoc(room(owner), { endedAt: serverTimestamp() });
        assert.ok((await getDocFromServer(room(owner))).data().endedAt);
        await denied(updateDoc(room(owner), { bufferSeconds: 5 }));
    } finally {
        unsubscribe?.();
        await Promise.all(apps.map(deleteApp));
    }
});
