// Public identifiers of the Discord app. DISCORD.appId must match DiscordClientId in desktop/DesktopSettings.cs.
const DISCORD = {
    appId: '1585783839714967787',
    publicKey: '6a00baa93ef0b996f8a363a0c8c400a269ea6070c4256918d48fa78948b0af83',
    api: 'https://discord.com/api/v10',
    tokenSecret: 'DISCORD_BOT_TOKEN',
    signatureHeader: 'x-signature-ed25519',
    timestampHeader: 'x-signature-timestamp',
    // Older signed requests are replays.
    maxAgeSeconds: 300,
};

const INTERACTION = { ping: 1, command: 2 };
const REPLY = { pong: 1, message: 4, deferredMessage: 5 };
const EPHEMERAL = 64;
const COMPONENT = { row: 1, button: 2, linkStyle: 5 };
const GUILD_CONTEXT = 0;
const CHAT_COMMAND = 1;
const DISCORD_ERROR = { unknownChannel: 10003, unknownMessage: 10008, missingAccess: 50001, missingPermissions: 50013 };
const PERMISSION = {
    manageGuild: 1n << 5n, viewChannel: 1n << 10n, sendMessages: 1n << 11n, embedLinks: 1n << 14n,
    createEvents: 1n << 44n, sendPolls: 1n << 49n,
};

const COMMAND = {
    setup: 'setup', connect: 'connect', party: 'party', history: 'history', text: 'text', poll: 'poll', schedule: 'schedule', link: 'link',
};
const OPTION_TYPE = { string: 3, integer: 4 };
const SETUP_OPTION = { timeZone: 'timezone' };
const TEXT_OPTION = { message: 'message', style: 'style', seconds: 'seconds' };
const POLL_OPTION = { movies: ['movie1', 'movie2', 'movie3', 'movie4', 'movie5', 'movie6'], question: 'question', hours: 'hours' };
const SCHEDULE_OPTION = { movie: 'movie', date: 'date', time: 'time', hours: 'length' };

// Lengths are Discord's limits.
const POLL = {
    maxQuestionLength: 300,
    maxAnswerLength: 55,
    requiredMovies: 2,
    defaultQuestion: 'What should we watch?',
    hourChoices: [1, 4, 8, 24, 72],
    defaultHours: 24,
};
const EVENT = {
    guildOnly: 2,
    external: 3,
    maxNameLength: 100,
    location: 'Stremio Party',
    hourChoices: [1, 2, 3, 4, 6],
    defaultHours: 3,
    maxAheadMs: 365 * 24 * 60 * 60 * 1000,
};

// The message posted when a shared party ends.
const RECAP = {
    // Shorter parties were only a try.
    minMs: 60000,
    maxStretchMs: 4 * 60 * 60 * 1000,
    countedLimit: 40,
    maxTitles: 8,
    maxEmojiLength: 16,
    maxEmojiCount: 10000,
};

// Text shown over the movie by /text. These must match src/party/text/model.ts.
const TEXT_STYLE = { title: 'title', epic: 'epic', neon: 'neon', glitch: 'glitch', typewriter: 'typewriter', crawl: 'crawl' };
const TEXT = {
    maxLength: 80,
    maxSenderLength: 32,
    defaultStyle: TEXT_STYLE.title,
    secondChoices: [3, 4, 5],
    defaultSeconds: 4,
    // Pause between two texts.
    gapMs: 500,
};

// Written only by these functions. Firestore rules give apps no access.
const STORE = {
    servers: 'discordServers',
    invites: 'discordInvites',
    links: 'discordLinks',
    parties: 'discordParties',
};

// These must match src/party/model.ts.
const PARTY = {
    root: 'watchParties',
    members: 'members',
    active: 'active',
    codeAlphabet: '23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
    codeLength: 8,
    maxAgeMs: 12 * 60 * 60 * 1000,
    hostTimeoutMs: 35000,
    guestTimeoutMs: 150000,
};
const PLAYBACK = { play: 'play', pause: 'pause', seek: 'seek', talk: 'talk' };

const BOT = {
    region: 'europe-central2',
    maxInstances: 5,
    inviteMs: 10 * 60 * 1000,
    shareCooldownMs: 15000,
    historyLimit: 30,
    historyShown: 10,
    requestTimeoutMs: 8000,
    joinPage: 'https://stremio-party-ba86f.web.app/join#',
    color: 0xa663d8,
    endedColor: 0x7c6f8f,
};

const CINEMETA = 'https://v3-cinemeta.strem.io/meta';

// The Windows app uploaded by desktop/publish.ps1. The file must match src/party/update/model.ts.
const RELEASE = {
    file: 'https://firebasestorage.googleapis.com/v0/b/stremio-party-ba86f.firebasestorage.app/o/releases%2FStremio-Party-Windows.zip',
    stremioPage: 'https://www.stremio.com/downloads',
};

// The app explains these to people. They must match BOT_PROBLEM in src/party/discord/model.ts.
const PROBLEM = {
    signIn: 'signIn',
    badCode: 'badCode',
    notLinked: 'notLinked',
    notSetUp: 'notSetUp',
    noParty: 'noParty',
    noTitle: 'noTitle',
    tooSoon: 'tooSoon',
    noAccess: 'noAccess',
    badPhoto: 'badPhoto',
};

// Party photos in Firebase Storage. These must match src/party/photo.ts and storage.rules.
const PHOTO = {
    collection: 'photos',
    folder: 'photos',
    files: { small: 'small.jpg', large: 'large.jpg' },
    type: 'image/jpeg',
    maxBytes: 500 * 1024,
    bucketSuffix: '.firebasestorage.app',
    host: 'https://firebasestorage.googleapis.com',
    // As long as a party can last.
    cacheControl: 'private, max-age=43200',
};

module.exports = {
    BOT, CHAT_COMMAND, CINEMETA, COMMAND, COMPONENT, DISCORD, DISCORD_ERROR, EPHEMERAL, EVENT, GUILD_CONTEXT, INTERACTION, OPTION_TYPE, PARTY,
    PERMISSION, PHOTO, PLAYBACK, POLL, POLL_OPTION, PROBLEM, RECAP, RELEASE, REPLY, SCHEDULE_OPTION, SETUP_OPTION, STORE, TEXT, TEXT_OPTION, TEXT_STYLE,
};
