// These must match functions/constants.js and functions/index.js.
export const BOT = {
    region: 'europe-central2',
    emulatorPort: 5001,
    link: 'linkDiscord',
    share: 'shareParty',
    serverStorage: 'watch-party.discord-server',
    // Discord's own limit.
    maxServerLength: 100,
} as const;

// Must match JoinPath and JoinCodeKey in desktop/DesktopSettings.cs.
export const JOIN_LINK = { path: '/stremio-party/join', pollMs: 1500 } as const;

export const BOT_PROBLEM = {
    signIn: ['WATCH_PARTY_BOT_SIGN_IN', 'Could not sign in to Watch Party. Restart the app and try again.'],
    badCode: ['WATCH_PARTY_BOT_BAD_CODE', 'This code is wrong or too old. Type /connect in Discord to get a new one.'],
    notLinked: ['WATCH_PARTY_BOT_NOT_LINKED', 'This app is not connected to a Discord server. Type /connect there and enter the code.'],
    notSetUp: ['WATCH_PARTY_BOT_NOT_SET_UP', 'Ask someone who manages the Discord server to type /setup in the channel for watch parties.'],
    noParty: ['WATCH_PARTY_BOT_NO_PARTY', 'This party has ended. Create a new one to share it.'],
    noTitle: ['WATCH_PARTY_BOT_NO_TITLE', 'Pick a movie or episode before sharing.'],
    tooSoon: ['WATCH_PARTY_BOT_TOO_SOON', 'You just shared this. Wait a few seconds.'],
    noAccess: ['WATCH_PARTY_BOT_NO_ACCESS', 'The bot cannot post in the Discord server. Ask someone who manages it to type /setup again.'],
    badPhoto: ['WATCH_PARTY_PHOTO_REFUSED', 'This photo was refused. Pick another picture.'],
} as const;
export type BotReason = keyof typeof BOT_PROBLEM;

// Something the person can fix, explained by BOT_PROBLEM.
export class BotError extends Error {
    readonly reason: BotReason;

    constructor(reason: BotReason) {
        super(reason);
        // The app compiles to ES5, where instanceof does not recognize Error subclasses otherwise.
        Object.setPrototypeOf(this, BotError.prototype);
        this.name = 'BotError';
        this.reason = reason;
    }
}

export function readBotReason(details: unknown): BotReason | null {
    if (typeof details !== 'object' || details === null || !('reason' in details)) return null;
    const { reason } = details;
    return typeof reason === 'string' && Object.hasOwn(BOT_PROBLEM, reason) ? reason as BotReason : null;
}
