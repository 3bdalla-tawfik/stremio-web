const { PARTY, STORE, TEXT, TEXT_STYLE } = require('./constants');
const { isOpen } = require('./party');

const RESULT = { shown: 'shown', busy: 'busy', ended: 'ended' };

const CUSTOM_EMOJI = /<a?(:\w+:)\d+>/g;
const INVISIBLE = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/gu;

// Players cannot draw a server's own emojis, so those become their names.
function cleanText(value, limit = TEXT.maxLength) {
    if (typeof value !== 'string') return '';
    const text = value.replace(CUSTOM_EMOJI, '$1').replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
    return Array.from(text).slice(0, limit).join('').trim();
}

const senderName = ({ nick, user }) =>
    Array.from(cleanText(nick ?? user.global_name ?? user.username)).slice(0, TEXT.maxSenderLength).join('');

// Reads the command's options and falls back to the defaults.
function readTextOptions(options = []) {
    const { message, style, seconds } = Object.fromEntries(options.map(({ name, value }) => [name, value]));
    return {
        text: cleanText(message),
        style: Object.hasOwn(TEXT_STYLE, style ?? '') ? style : TEXT.defaultStyle,
        seconds: TEXT.secondChoices.includes(seconds) ? seconds : TEXT.defaultSeconds,
    };
}

// Whether one of the person's connected apps is in this party.
async function isInParty(database, guildId, userId, room) {
    const links = await database.collection(STORE.links).where('userId', '==', userId).get();
    const members = links.docs.filter((link) => link.data().guildId === guildId)
        .map((link) => room.collection(PARTY.members).doc(link.id));
    if (members.length === 0) return false;
    return (await database.getAll(...members)).some((member) => member.data()?.status === PARTY.active);
}

const isShowing = (screenText, now) => screenText !== undefined && now < screenText.at + screenText.seconds * 1000 + TEXT.gapMs;

// Every player already follows the room, so writing here costs no extra reads. One text shows at a time.
function showText(database, room, screenText, now) {
    return database.runTransaction(async (transaction) => {
        const current = (await transaction.get(room)).data();
        if (!isOpen(current, now)) return RESULT.ended;
        if (isShowing(current.screenText, now)) return RESULT.busy;
        transaction.update(room, { screenText: { ...screenText, at: now } });
        return RESULT.shown;
    });
}

module.exports = { RESULT, cleanText, isInParty, readTextOptions, senderName, showText };
