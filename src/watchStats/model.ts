const MINUTE_MS = 60 * 1000;

export const STATS = {
    storagePrefix: 'watch-stats.',
    // Firestore rules repeat these names and limits.
    root: 'watchStats',
    devices: 'devices',
    maxLogLength: 700000,
    tickMs: 10 * 1000,
    // A sleeping PC must not add the time it slept.
    maxTickMs: 20 * 1000,
    syncMs: 60 * MINUTE_MS,
    // A title, a party, or a streak day counts after this long.
    countsAfterMs: 10 * MINUTE_MS,
    // Watching together takes at least two people.
    minPeople: 2,
    streakGoals: [3, 7, 14, 30, 50, 100, 200, 365],
    weekDays: 7,
} as const;

export const TITLE = { movie: 'movie', series: 'series' } as const;

// All durations are milliseconds. Days are local dates, such as 2026-12-25.
export type DayLog = { party: number; solo: number; titles: Record<string, number> };
export type PartyLog = { day: string; ms: number; people: number };
export type YearLog = { days: Record<string, DayLog>; parties: Record<string, PartyLog> };
export type WatchLog = Record<string, YearLog>;
export type WatchedMedia = { type: 'movie' | 'series'; id: string; videoId: string };
export type Sample = { at: Date; ms: number; media: WatchedMedia | null; party: { code: string; people: number } | null };
export type DaySummary = { day: string; partyMs: number; soloMs: number; parties: number; movies: number; episodes: number };
export type Streak = { current: number; best: number; doneToday: boolean };

const DAY = /^(\d{4})-\d{2}-\d{2}$/;
const YEAR = /^\d{4}$/;
const EMPTY_DAY: DayLog = { party: 0, solo: 0, titles: {} };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const counts = (ms: number) => ms >= STATS.countsAfterMs;

export function dayKey(date: Date) {
    const part = (value: number, length: number) => String(value).padStart(length, '0');
    return `${part(date.getFullYear(), 4)}-${part(date.getMonth() + 1, 2)}-${part(date.getDate(), 2)}`;
}

export const yearOf = (day: string) => day.slice(0, 4);

export function dateOf(day: string) {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year, month - 1, date);
}

export function addDays(day: string, amount: number) {
    const date = dateOf(day);
    date.setDate(date.getDate() + amount);
    return dayKey(date);
}

const titleKey = ({ type, id, videoId }: WatchedMedia) => `${type}:${type === TITLE.movie ? id : videoId}`;

export function addSample(log: WatchLog, { at, ms, media, party }: Sample): WatchLog {
    const day = dayKey(at);
    const year = yearOf(day);
    const { days, parties } = log[year] ?? { days: {}, parties: {} };
    const together = party !== null && party.people >= STATS.minPeople;
    const previous = days[day] ?? EMPTY_DAY;
    const titles = { ...previous.titles };
    if (media !== null) titles[titleKey(media)] = (titles[titleKey(media)] ?? 0) + ms;
    const known = together ? parties[party.code] : undefined;
    return {
        ...log,
        [year]: {
            days: {
                ...days,
                [day]: { party: previous.party + (together ? ms : 0), solo: previous.solo + (together ? 0 : ms), titles },
            },
            // A party that runs past midnight stays on the day it started.
            parties: together ? {
                ...parties,
                [party.code]: { day: known?.day ?? day, ms: (known?.ms ?? 0) + ms, people: Math.max(known?.people ?? 0, party.people) },
            } : parties,
        },
    };
}

// Drops damaged entries and keeps the rest.
export function parseYearLog(value: unknown): YearLog {
    const stored = isRecord(value) ? value : {};
    const entries = (part: unknown) => isRecord(part) ? Object.entries(part) : [];
    const days = entries(stored.days).flatMap(([day, entry]) => {
        if (!DAY.test(day) || !isRecord(entry) || !isAmount(entry.party) || !isAmount(entry.solo)) return [];
        const titles = entries(entry.titles).filter((title): title is [string, number] => isAmount(title[1]));
        return [[day, { party: entry.party, solo: entry.solo, titles: Object.fromEntries(titles) }] as const];
    });
    const parties = entries(stored.parties).flatMap(([code, entry]) =>
        isRecord(entry) && typeof entry.day === 'string' && DAY.test(entry.day) && isAmount(entry.ms) && isAmount(entry.people) ?
            [[code, { day: entry.day, ms: entry.ms, people: entry.people }] as const] : []);
    return { days: Object.fromEntries(days), parties: Object.fromEntries(parties) };
}

export function parseLog(value: unknown): WatchLog {
    if (!isRecord(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([year]) => YEAR.test(year)).map(([year, log]) => [year, parseYearLog(log)]));
}

function mergeYears(left: YearLog, right: YearLog): YearLog {
    const days = { ...left.days };
    Object.entries(right.days).forEach(([day, entry]) => {
        const known = days[day] ?? EMPTY_DAY;
        const titles = { ...known.titles };
        Object.entries(entry.titles).forEach(([title, ms]) => { titles[title] = (titles[title] ?? 0) + ms; });
        days[day] = { party: known.party + entry.party, solo: known.solo + entry.solo, titles };
    });
    const parties = { ...left.parties };
    Object.entries(right.parties).forEach(([code, party]) => {
        const known = parties[code];
        parties[code] = known === undefined ? party : {
            day: known.day < party.day ? known.day : party.day,
            ms: known.ms + party.ms,
            people: Math.max(known.people, party.people),
        };
    });
    return { days, parties };
}

// Adds up what different PCs recorded.
export function mergeLogs(left: WatchLog, right: WatchLog): WatchLog {
    const merged = { ...left };
    Object.entries(right).forEach(([year, log]) => {
        merged[year] = merged[year] === undefined ? log : mergeYears(merged[year], log);
    });
    return merged;
}

const countTitles = (titles: Record<string, number>, type: string) =>
    Object.entries(titles).filter(([title, ms]) => title.startsWith(`${type}:`) && counts(ms)).length;

export function summarizeDays(log: WatchLog, year: string): Record<string, DaySummary> {
    const { days, parties } = log[year] ?? { days: {}, parties: {} };
    const started = Object.values(parties).filter(({ ms }) => counts(ms));
    return Object.fromEntries(Object.entries(days).map(([day, { party, solo, titles }]) => [day, {
        day,
        partyMs: party,
        soloMs: solo,
        parties: started.filter((entry) => entry.day === day).length,
        movies: countTitles(titles, TITLE.movie),
        episodes: countTitles(titles, TITLE.series),
    }]));
}

const pick = (parties: PartyLog[], better: (candidate: PartyLog, best: PartyLog) => boolean) =>
    parties.reduce<PartyLog | null>((best, party) => best === null || better(party, best) ? party : best, null);

export function summarizeYear(log: WatchLog, year: string) {
    const { days, parties } = log[year] ?? { days: {}, parties: {} };
    // A movie watched over several evenings is one movie.
    const titles: Record<string, number> = {};
    let partyMs = 0;
    let soloMs = 0;
    Object.values(days).forEach((day) => {
        partyMs += day.party;
        soloMs += day.solo;
        Object.entries(day.titles).forEach(([title, ms]) => { titles[title] = (titles[title] ?? 0) + ms; });
    });
    const held = Object.values(parties).filter(({ ms }) => counts(ms)).sort((left, right) => left.day.localeCompare(right.day));
    return {
        partyMs,
        soloMs,
        movies: countTitles(titles, TITLE.movie),
        episodes: countTitles(titles, TITLE.series),
        parties: held.length,
        largest: pick(held, (party, best) => party.people > best.people),
        smallest: pick(held, (party, best) => party.people < best.people),
        longest: pick(held, (party, best) => party.ms > best.ms),
        shortest: pick(held, (party, best) => party.ms < best.ms),
    };
}

// Days in a row with a party. Today does not break it until it is over.
export function partyStreak(log: WatchLog, today: string): Streak {
    const partyDays = new Set(Object.values(log).flatMap(({ days }) =>
        Object.entries(days).filter(([, { party }]) => counts(party)).map(([day]) => day)));
    const lengthUntil = (last: string) => {
        let length = 0;
        for (let day = last; partyDays.has(day); day = addDays(day, -1)) length++;
        return length;
    };
    const ends = Array.from(partyDays).filter((day) => !partyDays.has(addDays(day, 1)));
    const doneToday = partyDays.has(today);
    return {
        current: lengthUntil(doneToday ? today : addDays(today, -1)),
        best: Math.max(0, ...ends.map(lengthUntil)),
        doneToday,
    };
}

export const nextGoal = (days: number) => STATS.streakGoals.find((goal) => goal > days) ?? null;

export const toMinutes = (ms: number) => Math.floor(ms / MINUTE_MS);
