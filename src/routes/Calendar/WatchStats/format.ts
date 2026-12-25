import { dateOf, toMinutes } from 'stremio/watchStats/model';

const MINUTES_PER_HOUR = 60;

// 3h 10m, or 24m below an hour.
export function formatDuration(ms: number) {
    const minutes = toMinutes(ms);
    const hours = Math.floor(minutes / MINUTES_PER_HOUR);
    return hours > 0 ? `${hours}h ${minutes % MINUTES_PER_HOUR}m` : `${minutes}m`;
}

export const formatDay = (day: string, language: string) =>
    dateOf(day).toLocaleDateString(language, { day: 'numeric', month: 'short', weekday: 'short' });

export const formatMonth = (day: string, language: string) => dateOf(day).toLocaleDateString(language, { month: 'short' });

export const formatWeekday = (day: string, language: string) => dateOf(day).toLocaleDateString(language, { weekday: 'narrow' });
