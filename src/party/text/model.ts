// The Discord bot repeats these in functions/constants.js.
export const TEXT_STYLE = {
    title: 'title', epic: 'epic', neon: 'neon', glitch: 'glitch', typewriter: 'typewriter', crawl: 'crawl',
} as const;
export type TextStyle = typeof TEXT_STYLE[keyof typeof TEXT_STYLE];

export const TEXT = {
    maxLength: 80,
    maxSenderLength: 32,
    secondChoices: [3, 4, 5],
    defaultSeconds: 4,
    // Pause between two texts.
    gapMs: 500,
    // Older texts seen on join or reconnect are not replayed. Leaves room for a slow bot.
    freshMs: 10000,
} as const;

// Written by the bot, the host, and guests whom the host allows.
export type ScreenText = { text: string; sender: string; style: TextStyle; seconds: number; at: number };

// How long each letter takes to come and go, and how far the first letter is ahead of the last.
// Both must fit into the shortest text together.
type Timing = { inMs: number; inSpreadMs: number; outMs: number; outSpreadMs: number };
export const TIMING: Record<TextStyle, Timing> = {
    title: { inMs: 900, inSpreadMs: 350, outMs: 700, outSpreadMs: 200 },
    epic: { inMs: 800, inSpreadMs: 400, outMs: 500, outSpreadMs: 150 },
    neon: { inMs: 700, inSpreadMs: 500, outMs: 450, outSpreadMs: 250 },
    glitch: { inMs: 450, inSpreadMs: 250, outMs: 400, outSpreadMs: 200 },
    typewriter: { inMs: 1, inSpreadMs: 1100, outMs: 1, outSpreadMs: 500 },
    // The whole block moves at once, for as long as the text shows.
    crawl: { inMs: 0, inSpreadMs: 0, outMs: 0, outSpreadMs: 0 },
};

const TEXT_SIZES = [
    { upTo: 12, size: '9vw' },
    { upTo: 30, size: '6.5vw' },
    { upTo: Infinity, size: '4.5vw' },
] as const;
export const textSize = (text: string) => TEXT_SIZES.find(({ upTo }) => Array.from(text).length <= upTo)!.size;

export function validScreenText(value: ScreenText) {
    return typeof value.text === 'string' && value.text.length > 0 && Array.from(value.text).length <= TEXT.maxLength &&
        typeof value.sender === 'string' && Array.from(value.sender).length <= TEXT.maxSenderLength &&
        Object.hasOwn(TIMING, value.style) && (TEXT.secondChoices as readonly number[]).includes(value.seconds) &&
        Number.isFinite(value.at);
}

// One line without invisible characters, as the bot does it for /text.
export const cleanScreenText = (value: string) =>
    Array.from(value.replace(/[\s\p{Cc}]+/gu, ' ').replace(/[\u202A-\u202E\u2066-\u2069]/g, '').trim()).slice(0, TEXT.maxLength).join('').trim();

// One text shows at a time.
export const screenBusy = (last: ScreenText | undefined, now: number) =>
    last !== undefined && now < last.at + last.seconds * 1000 + TEXT.gapMs;

export const isFresh = ({ at }: ScreenText, now: number) => now - at < TEXT.freshMs;

const RIGHT_TO_LEFT = /^\P{L}*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
export const textDirection = (text: string) => RIGHT_TO_LEFT.test(text) ? 'rtl' : 'ltr';

// Letters of these scripts join, so such words must stay in one piece.
const JOINED = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}]/u;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export type Piece = {
    value: string;
    emoji: boolean;
    // Distance from the middle of its word, in letters.
    offset: number;
    // When it comes, from 0 for the first piece to 1 for the last.
    order: number;
};

// Splits a text into words, and words into the pieces that move separately.
export function splitText(text: string): Piece[][] {
    const words = text.split(' ').filter(Boolean)
        .map((word) => JOINED.test(word) ? [word] : Array.from(graphemes.segment(word), ({ segment }) => segment));
    const last = Math.max(1, words.flat().length - 1);
    let index = 0;
    return words.map((pieces) => pieces.map((value, position) => ({
        value,
        emoji: EMOJI.test(value),
        offset: position - (pieces.length - 1) / 2,
        order: index++ / last,
    })));
}

// Start of the In and Out animations of a piece, in milliseconds.
export function pieceDelays(style: TextStyle, seconds: number, order: number) {
    const { inSpreadMs, outMs, outSpreadMs } = TIMING[style];
    // A typewriter erases from the end.
    const outOrder = style === TEXT_STYLE.typewriter ? 1 - order : order;
    return {
        inDelay: Math.round(order * inSpreadMs),
        outDelay: Math.round(seconds * 1000 - outMs - outSpreadMs * (1 - outOrder)),
    };
}
