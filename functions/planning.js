const { DISCORD_ERROR, EVENT, PERMISSION, POLL, POLL_OPTION, SCHEDULE_OPTION, STORE } = require('./constants');
const { DiscordError } = require('./discord');
const { NO_PINGS, say } = require('./messages');
const { cleanText } = require('./screenText');

const POLL_NEEDED = PERMISSION.viewChannel | PERMISSION.sendMessages | PERMISSION.sendPolls;
const REINVITE = 'Ask someone who manages this server to add me again with the link in the setup guide, which includes the new permissions.';

const readOptions = (options = []) => Object.fromEntries(options.map(({ name, value }) => [name, value]));
const isRefused = (failure) => failure instanceof DiscordError &&
    [DISCORD_ERROR.missingAccess, DISCORD_ERROR.missingPermissions].includes(failure.code);

// Accepts a full name such as Europe/Warsaw, or only its city.
function findTimeZone(value) {
    const wanted = cleanText(value).toLowerCase().replace(/ /g, '_');
    if (wanted === '') return null;
    const zones = [...Intl.supportedValuesOf('timeZone'), 'UTC'];
    return zones.find((zone) => zone.toLowerCase() === wanted) ??
        zones.find((zone) => zone.toLowerCase().split('/').at(-1) === wanted) ?? null;
}

// The local date and time in a zone, as if it were UTC.
function wallClock(at, timeZone) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(at);
    const { year, month, day, hour, minute, second } = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(year, month - 1, day, hour, minute, second);
}

function readTime(value) {
    const [, hour, minute = '00', half] = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(value.trim()) ?? [];
    if (hour === undefined || Number(minute) > 59) return null;
    if (half === undefined) return Number(hour) < 24 ? { hour: Number(hour), minute: Number(minute) } : null;
    if (Number(hour) < 1 || Number(hour) > 12) return null;
    return { hour: Number(hour) % 12 + (half.toLowerCase() === 'pm' ? 12 : 0), minute: Number(minute) };
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_MS = 24 * 60 * 60 * 1000;

// Start of the day, as if it were UTC. A weekday is the next one, today included.
function readDate(value, today) {
    const name = value.trim().toLowerCase();
    if (name === 'today') return today;
    if (name === 'tomorrow') return today + DAY_MS;
    if (DAYS.includes(name)) return today + (DAYS.indexOf(name) - new Date(today).getUTCDay() + 7) % 7 * DAY_MS;
    const [, year, month, day] = (/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(name) ?? []).map(Number);
    if (year === undefined) return null;
    const date = new Date(Date.UTC(year, month - 1, day));
    // Rejects dates such as February 31.
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.getTime() : null;
}

// Turns what people type into a moment, or null when it cannot be read.
function readMoment(date, time, timeZone, now) {
    const today = Math.floor(wallClock(now, timeZone) / DAY_MS) * DAY_MS;
    const day = readDate(date, today);
    const clock = readTime(time);
    if (day === null || clock === null) return null;
    const wanted = day + (clock.hour * 60 + clock.minute) * 60000;
    // The second step corrects the offset when clocks change that day.
    const guess = wanted - (wallClock(wanted, timeZone) - wanted);
    return guess - (wallClock(guess, timeZone) - wanted);
}

// Puts a vote on what to watch into the channel. Discord counts the votes and announces the result.
async function poll(database, { channel_id: channelId, member, data, app_permissions: allowed }, now, bot) {
    if ((BigInt(allowed ?? 0) & POLL_NEEDED) !== POLL_NEEDED) return say(`I cannot create polls in this channel. ${REINVITE}`);
    const options = readOptions(data.options);
    const answers = POLL_OPTION.movies.map((name) => cleanText(options[name], POLL.maxAnswerLength)).filter(Boolean);
    if (new Set(answers).size < 2) return say('Name at least two different movies.');
    await bot.sendMessage(channelId, {
        content: `<@${member.user.id}> started a vote:`,
        allowed_mentions: NO_PINGS,
        poll: {
            question: { text: cleanText(options[POLL_OPTION.question], POLL.maxQuestionLength) || POLL.defaultQuestion },
            answers: [...new Set(answers)].map((text) => ({ poll_media: { text } })),
            duration: POLL.hourChoices.includes(options[POLL_OPTION.hours]) ? options[POLL_OPTION.hours] : POLL.defaultHours,
            allow_multiselect: false,
        },
    });
    return say('Your poll is up.');
}

// Creates a Discord event, which everyone sees in their own time zone.
async function schedule(database, { guild_id: guildId, member, data }, now, bot) {
    const options = readOptions(data.options);
    const { timeZone } = (await database.collection(STORE.servers).doc(guildId).get()).data() ?? {};
    if (!timeZone) return say('Ask someone who manages this server to set its time zone first, for example `/setup timezone:Europe/Warsaw`.');
    const startsAt = readMoment(String(options[SCHEDULE_OPTION.date]), String(options[SCHEDULE_OPTION.time]), timeZone, now);
    if (startsAt === null) return say('I cannot read that date or time. Use a date like `today`, `friday` or `2027-01-31`, and a time like `21:00` or `9pm`.');
    if (startsAt <= now) return say(`That time has passed. I use the time zone ${timeZone}.`);
    if (startsAt > now + EVENT.maxAheadMs) return say('Choose a day within the next year.');
    const name = cleanText(options[SCHEDULE_OPTION.movie], EVENT.maxNameLength);
    if (name === '') return say('Name the movie.');
    const hours = EVENT.hourChoices.includes(options[SCHEDULE_OPTION.hours]) ? options[SCHEDULE_OPTION.hours] : EVENT.defaultHours;
    try {
        const { id } = await bot.createEvent(guildId, {
            name,
            description: `Movie night planned by <@${member.user.id}>. Watch it together in Stremio Party.`,
            privacy_level: EVENT.guildOnly,
            entity_type: EVENT.external,
            entity_metadata: { location: EVENT.location },
            scheduled_start_time: new Date(startsAt).toISOString(),
            scheduled_end_time: new Date(startsAt + hours * 60 * 60 * 1000).toISOString(),
        });
        return say(`🎬 Movie night on <t:${Math.floor(startsAt / 1000)}:F>\nhttps://discord.com/events/${guildId}/${id}`);
    } catch (failure) {
        if (isRefused(failure)) return say(`I cannot create events in this server. ${REINVITE}`);
        throw failure;
    }
}

module.exports = { findTimeZone, poll, readMoment, readOptions, schedule };
