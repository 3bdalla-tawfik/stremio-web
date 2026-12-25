const { BOT, COMPONENT, PLAYBACK, RELEASE } = require('./constants');
const { isPlaying, positionAt } = require('./party');

const SOMEONE = 'Someone';
// The bot repeats names that people typed, so it never pings anyone.
const NO_PINGS = { parse: [] };

// Shows typed names as plain text, without Discord formatting, links or mentions.
const plain = (value) => (value?.trim() || SOMEONE).replace(/[\\`*_~|<>[\]()#@:]/g, '\\$&');

function clock(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const pad = (value) => String(value).padStart(2, '0');
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
}

const ago = (at) => `<t:${Math.floor(at / 1000)}:R>`;
const titleLine = ({ name, year }) => year ? `${name} (${year})` : name;
const linkButton = (label, url) => [{
    type: COMPONENT.row,
    components: [{ type: COMPONENT.button, style: COMPONENT.linkStyle, label, url }],
}];
const joinButton = (code) => linkButton('Watch together', `${BOT.joinPage}${code}`);

const say = (content) => ({ content, allowed_mentions: NO_PINGS });

function describeEntry({ kind, name, speaker, position, afterTalk }) {
    const who = plain(name);
    switch (kind) {
        case PLAYBACK.play: return afterTalk ? `▶️ Resumed at ${clock(position)} after talking` : `▶️ ${who} played at ${clock(position)}`;
        case PLAYBACK.pause: return `⏸️ ${who} paused at ${clock(position)}`;
        case PLAYBACK.seek: return `⏩ ${who} jumped to ${clock(position)}`;
        default: return `🗣️ Paused at ${clock(position)} because ${plain(speaker)} was talking`;
    }
}

// The message posted by Share to Discord.
function inviteCard({ code, title, sharedBy, ended }) {
    return {
        embeds: [{
            title: titleLine(title),
            description: ended ? 'This party has ended.' : `<@${sharedBy}> is watching this on Stremio. Join in!`,
            color: ended ? BOT.endedColor : BOT.color,
            ...(title.poster && { thumbnail: { url: title.poster } }),
            ...(!ended && { footer: { text: `Party code: ${code}` } }),
        }],
        components: ended ? [] : joinButton(code),
        allowed_mentions: NO_PINGS,
    };
}

function partyCard({ code, title, room, names, lastEntry, now }) {
    const playing = isPlaying(room.playback);
    return {
        embeds: [{
            title: titleLine(title),
            description: `${playing ? '▶️ Playing' : '⏸️ Paused'} at ${clock(positionAt(room.playback, now))}`,
            color: BOT.color,
            fields: [
                { name: `Watching (${names.length})`, value: names.map(plain).join(', ').slice(0, 1000) || 'Nobody right now' },
                ...(lastEntry ? [{ name: 'Last change', value: `${describeEntry(lastEntry)} ${ago(lastEntry.at)}` }] : []),
            ],
            ...(title.poster && { thumbnail: { url: title.poster } }),
        }],
        components: joinButton(code),
        allowed_mentions: NO_PINGS,
    };
}

function historyMessage(history) {
    if (history.length === 0) return say('Nobody has played, paused or skipped yet.');
    return say(history.slice(-BOT.historyShown).reverse().map((entry) => `${describeEntry(entry)} ${ago(entry.at)}`).join('\n'));
}

function duration(milliseconds) {
    const minutes = Math.round(milliseconds / 60000);
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// The message posted when a party ends.
function recapCard({ titles, playedMs, names, pauser, emoji }) {
    const fields = [
        { name: 'Watched', value: duration(playedMs) },
        { name: `Together (${names.length})`, value: names.map(plain).join(', ').slice(0, 1000) || SOMEONE },
        ...(pauser ? [{ name: 'Most pauses', value: `⏸️ ${plain(pauser.name)} (${pauser.count})` }] : []),
        ...(emoji ? [{ name: 'Favorite reaction', value: `${emoji.emoji} × ${emoji.count}` }] : []),
    ];
    return {
        embeds: [{
            title: 'Party recap',
            description: titles.join('\n'),
            color: BOT.color,
            fields: fields.map((field) => ({ ...field, inline: true })),
        }],
        allowed_mentions: NO_PINGS,
    };
}

// The answer to /link.
function releaseCard({ version, address }) {
    return {
        embeds: [{
            title: `Stremio Party for Windows, version ${version}`,
            description: [
                `1. Install [Stremio 5](${RELEASE.stremioPage}) if you do not have it.`,
                '2. Exit Stremio from the system tray.',
                '3. Download the ZIP and extract all of it.',
                '4. Open **Stremio Party.exe**.',
            ].join('\n'),
            color: BOT.color,
        }],
        components: linkButton('Download', address),
        allowed_mentions: NO_PINGS,
    };
}

module.exports = { NO_PINGS, clock, describeEntry, historyMessage, inviteCard, partyCard, plain, recapCard, releaseCard, say };
