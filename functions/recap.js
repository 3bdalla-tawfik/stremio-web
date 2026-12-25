const { PLAYBACK, PARTY, RECAP } = require('./constants');
const { positionAt } = require('./party');

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const isEmoji = (value) => EMOJI.test(value) && !/[\p{L}\s<>@]/u.test(value) && Array.from(value).length <= RECAP.maxEmojiLength;

const newRecap = (title) => ({ titles: [title.name], playedMs: 0, pauses: {}, counted: [] });

// How long the movie ran until this change.
function playedBefore(before, after) {
    const { target } = before.playback;
    if (!target.playing) return 0;
    const ended = before.endedAt === null && after.endedAt !== null;
    if (!ended && before.playback.revision === after.playback.revision && before.mediaRevision === after.mediaRevision) return 0;
    const stoppedAt = ended ? after.endedAt.toMillis() : after.playback.previous.at;
    if (stoppedAt <= target.at) return 0;
    // Playback runs on past the credits when nobody closes the player.
    return Math.min(RECAP.maxStretchMs, positionAt(before.playback, stoppedAt) - target.position);
}

const changeId = ({ mediaRevision, playback, endedAt }) => `${mediaRevision}:${playback.revision}${endedAt === null ? '' : ':end'}`;

// Events can arrive twice, so each change counts once.
function addToRecap(recap, { id, playedMs, change, name }) {
    if (recap.counted.includes(id)) return recap;
    const pauses = { ...recap.pauses };
    if (change?.kind === PLAYBACK.pause && change.by !== null) {
        pauses[change.by] = { name: name || pauses[change.by]?.name || '', count: (pauses[change.by]?.count ?? 0) + 1 };
    }
    return { ...recap, pauses, playedMs: recap.playedMs + playedMs, counted: [...recap.counted, id].slice(-RECAP.countedLimit) };
}

const addTitle = (recap, { name }) =>
    recap.titles.includes(name) ? recap : { ...recap, titles: [...recap.titles, name].slice(-RECAP.maxTitles) };

const highest = (entries) => entries.reduce((best, entry) => best === null || entry.count > best.count ? entry : best, null);

// Members write their own emoji counts, so only real emojis and plausible numbers are used.
function topEmoji(members) {
    const counts = new Map();
    members.flatMap(({ emojis }) => Object.entries(emojis ?? {})).forEach(([emoji, count]) => {
        if (isEmoji(emoji) && Number.isInteger(count) && count > 0) counts.set(emoji, (counts.get(emoji) ?? 0) + Math.min(count, RECAP.maxEmojiCount));
    });
    return highest(Array.from(counts, ([emoji, count]) => ({ emoji, count })));
}

// What the recap message shows, or null when the party was too short to mention.
function summarize(recap, members) {
    if (recap.playedMs < RECAP.minMs) return null;
    return {
        titles: recap.titles,
        playedMs: recap.playedMs,
        names: members.filter(({ status }) => status === PARTY.active).map(({ name }) => name),
        pauser: highest(Object.values(recap.pauses)),
        emoji: topEmoji(members),
    };
}

module.exports = { addTitle, addToRecap, changeId, newRecap, playedBefore, summarize };
