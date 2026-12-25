const {
    BOT, CHAT_COMMAND, COMMAND, EVENT, GUILD_CONTEXT, OPTION_TYPE, PARTY, PERMISSION, POLL, POLL_OPTION, SCHEDULE_OPTION, SETUP_OPTION, STORE,
    TEXT, TEXT_OPTION, TEXT_STYLE,
} = require('./constants');
const { historyMessage, partyCard, say } = require('./messages');
const { isOpen, partyCode, watching } = require('./party');
const { findTimeZone, poll, readOptions, schedule } = require('./planning');
const { link } = require('./release');
const { RESULT, isInParty, readTextOptions, senderName, showText } = require('./screenText');

const NEEDED = PERMISSION.viewChannel | PERMISSION.sendMessages | PERMISSION.embedLinks;
const NO_PARTY = 'No party is open. In Stremio Party, open a movie and select **Share to Discord**.';

const TEXT_ANSWER = {
    [RESULT.shown]: 'Your text is on the screen.',
    [RESULT.busy]: 'Another text is still on the screen. Try again in a few seconds.',
    [RESULT.ended]: NO_PARTY,
};

const STYLE_CHOICES = [
    { name: 'Title: letters spread apart', value: TEXT_STYLE.title },
    { name: 'Epic: golden slam', value: TEXT_STYLE.epic },
    { name: 'Neon: flickering glow', value: TEXT_STYLE.neon },
    { name: 'Glitch: broken signal', value: TEXT_STYLE.glitch },
    { name: 'Typewriter: typed, then erased', value: TEXT_STYLE.typewriter },
    { name: 'Crawl: drifts into the distance', value: TEXT_STYLE.crawl },
];

const hourChoices = (choices) => choices.map((hours) => ({ name: hours === 1 ? '1 hour' : `${hours} hours`, value: hours }));

// The list registered with Discord by register.js.
const definitions = [
    {
        name: COMMAND.setup,
        description: 'Post watch parties in this channel',
        default_member_permissions: String(PERMISSION.manageGuild),
        options: [{ type: OPTION_TYPE.string, name: SETUP_OPTION.timeZone, description: 'Time zone for /schedule, such as Europe/Warsaw or Cairo', max_length: 60 }],
    },
    { name: COMMAND.connect, description: 'Get a code that lets your Stremio Party share to this server' },
    { name: COMMAND.party, description: 'Show the current party, who is watching, and who paused' },
    { name: COMMAND.history, description: 'Show who played, paused and skipped' },
    { name: COMMAND.link, description: 'Get the newest Stremio Party for Windows' },
    {
        name: COMMAND.text,
        description: 'Show a text over the movie for everyone in the party',
        options: [
            {
                type: OPTION_TYPE.string, name: TEXT_OPTION.message, description: 'What to show',
                required: true, min_length: 1, max_length: TEXT.maxLength,
            },
            { type: OPTION_TYPE.string, name: TEXT_OPTION.style, description: 'How it looks', choices: STYLE_CHOICES },
            {
                type: OPTION_TYPE.integer, name: TEXT_OPTION.seconds, description: 'How long it stays',
                choices: TEXT.secondChoices.map((seconds) => ({ name: `${seconds} seconds`, value: seconds })),
            },
        ],
    },
    // People need the same permission as for doing this in Discord itself, so the bot opens no way around it.
    {
        name: COMMAND.poll,
        description: 'Vote on what to watch',
        default_member_permissions: String(PERMISSION.sendPolls),
        options: [
            ...POLL_OPTION.movies.map((name, index) => ({
                type: OPTION_TYPE.string, name, description: `Movie ${index + 1}`, required: index < POLL.requiredMovies, max_length: POLL.maxAnswerLength,
            })),
            { type: OPTION_TYPE.string, name: POLL_OPTION.question, description: `Instead of "${POLL.defaultQuestion}"`, max_length: POLL.maxQuestionLength },
            { type: OPTION_TYPE.integer, name: POLL_OPTION.hours, description: 'How long people can vote', choices: hourChoices(POLL.hourChoices) },
        ],
    },
    {
        name: COMMAND.schedule,
        description: 'Plan a movie night as a Discord event',
        default_member_permissions: String(PERMISSION.createEvents),
        options: [
            { type: OPTION_TYPE.string, name: SCHEDULE_OPTION.movie, description: 'What you will watch', required: true, max_length: EVENT.maxNameLength },
            { type: OPTION_TYPE.string, name: SCHEDULE_OPTION.date, description: 'today, tomorrow, friday or 2027-01-31', required: true, max_length: 20 },
            { type: OPTION_TYPE.string, name: SCHEDULE_OPTION.time, description: '21:00 or 9pm, in the time zone of this server', required: true, max_length: 10 },
            { type: OPTION_TYPE.integer, name: SCHEDULE_OPTION.hours, description: 'How long it takes', choices: hourChoices(EVENT.hourChoices) },
        ],
    },
].map((command) => ({ type: CHAT_COMMAND, contexts: [GUILD_CONTEXT], ...command }));

// Only the person who asked sees these answers.
const isPrivate = (name) => [COMMAND.setup, COMMAND.connect, COMMAND.text, COMMAND.poll].includes(name);

async function setup(database, { guild_id: guildId, channel_id: channelId, member, data, app_permissions: allowed }) {
    if ((BigInt(member.permissions) & PERMISSION.manageGuild) === 0n) return say('Only people who can manage this server can do this.');
    if ((BigInt(allowed ?? 0) & NEEDED) !== NEEDED) {
        return say('I cannot post here. Allow me to **View Channel**, **Send Messages** and **Embed Links** in this channel, then try again.');
    }
    const typedZone = readOptions(data.options)[SETUP_OPTION.timeZone];
    const timeZone = typedZone === undefined ? undefined : findTimeZone(typedZone);
    if (timeZone === null) return say('I do not know that time zone. Use a name like `Europe/Warsaw` or a large city like `Cairo`.');
    await database.collection(STORE.servers).doc(guildId).set({ channelId, ...(timeZone && { timeZone }) }, { merge: true });
    const zoneLine = timeZone ? ` \`/schedule\` uses the time zone ${timeZone}.` : '';
    return say(`Done. Watch parties will be posted in this channel.${zoneLine} Everyone who wants to share a movie runs \`/connect\` once.`);
}

async function connect(database, { guild_id: guildId, member }, now) {
    const server = await database.collection(STORE.servers).doc(guildId).get();
    if (!server.exists) return say('Ask someone who manages this server to run `/setup` in the channel for watch parties first.');
    const code = partyCode();
    await database.collection(STORE.invites).doc(code).create({ guildId, userId: member.user.id, expiresAt: now + BOT.inviteMs });
    return say(`Your code is \`${code}\`. In Stremio Party, open **Watch Party**, choose **Discord**, then **Discord server**, and enter it. It works once, for ${BOT.inviteMs / 60000} minutes. Do not share it: it posts as you.`);
}

// The party shared last in this server, or null once it has ended.
async function currentParty(database, guildId, now) {
    const server = await database.collection(STORE.servers).doc(guildId).get();
    const code = server.data()?.partyCode;
    if (!code) return null;
    const room = database.collection(PARTY.root).doc(code);
    const [snapshot, shared] = await Promise.all([room.get(), database.collection(STORE.parties).doc(code).get()]);
    if (!isOpen(snapshot.data(), now) || shared.data()?.guildId !== guildId) return null;
    return { code, reference: room, room: snapshot.data(), shared: shared.data() };
}

async function party(database, { guild_id: guildId }, now) {
    const current = await currentParty(database, guildId, now);
    if (current === null) return say(NO_PARTY);
    const { code, reference, room, shared } = current;
    const members = await reference.collection(PARTY.members).get();
    const names = watching(room, members.docs.map((member) => ({ uid: member.id, ...member.data() })), now);
    return partyCard({ code, title: shared.title, room, names, lastEntry: shared.history.at(-1), now });
}

async function history(database, { guild_id: guildId }, now) {
    const current = await currentParty(database, guildId, now);
    return current === null ? say(NO_PARTY) : historyMessage(current.shared.history);
}

async function text(database, { guild_id: guildId, member, data }, now) {
    const options = readTextOptions(data.options);
    if (options.text === '') return say('Type a text to show.');
    const current = await currentParty(database, guildId, now);
    if (current === null) return say(NO_PARTY);
    if (!await isInParty(database, guildId, member.user.id, current.reference)) {
        return say('Only people in this party can do this. Join it in Stremio Party. If you already did, run `/connect` once and enter the code there.');
    }
    return say(TEXT_ANSWER[await showText(database, current.reference, { ...options, sender: senderName(member) }, now)]);
}

const handlers = {
    [COMMAND.setup]: setup, [COMMAND.connect]: connect, [COMMAND.party]: party, [COMMAND.history]: history, [COMMAND.text]: text,
    [COMMAND.poll]: poll, [COMMAND.schedule]: schedule, [COMMAND.link]: link,
};

function runCommand(database, interaction, now, bot) {
    const { data, guild_id: guildId, member } = interaction;
    if (!guildId || !member) return say('Use this command in a server.');
    return Object.hasOwn(handlers, data.name) ? handlers[data.name](database, interaction, now, bot) : say('I do not know this command.');
}

module.exports = { definitions, isPrivate, runCommand };
