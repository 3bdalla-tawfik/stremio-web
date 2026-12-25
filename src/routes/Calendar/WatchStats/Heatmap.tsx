import React, { useState } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { addDays, dateOf, type DaySummary } from 'stremio/watchStats/model';
import { formatDay, formatDuration, formatMonth } from './format';
import styles from './stats.less';

const MONTHS = 12;
const WEEK = 7;
const HOUR_MS = 60 * 60 * 1000;
// Time together from which a day gets the next brighter step.
const LEVELS_MS = [HOUR_MS, 2.5 * HOUR_MS];

type Props = { year: string; days: Record<string, DaySummary>; today: string };

const levelOf = (partyMs: number) => LEVELS_MS.filter((limit) => partyMs >= limit).length;

export default function Heatmap({ year, days, today }: Props) {
    const { t, i18n } = useTranslation();
    const [pointed, setPointed] = useState<string | null>(null);
    const first = `${year}-01-01`;
    // Weeks start on Monday, like the calendar.
    const offset = (dateOf(first).getDay() + WEEK - 1) % WEEK;
    const length = Math.round((dateOf(`${Number(year) + 1}-01-01`).getTime() - dateOf(first).getTime()) / (24 * HOUR_MS));
    const dates = Array.from({ length }, (_, index) => addDays(first, index));
    const months = Array.from({ length: MONTHS }, (_, month) => `${year}-${String(month + 1).padStart(2, '0')}-01`);
    const columnOf = (day: string) => Math.floor((offset + dates.indexOf(day)) / WEEK) + 1;

    const describe = (day: string) => {
        const summary = days[day];
        const parts = summary === undefined ? [t('WATCH_STATS_NOTHING', { defaultValue: 'Nothing watched' })] : [
            summary.partyMs > 0 && t('WATCH_STATS_TIME_TOGETHER', { defaultValue: '{{time}} together', time: formatDuration(summary.partyMs) }),
            summary.soloMs > 0 && t('WATCH_STATS_TIME_ALONE', { defaultValue: '{{time}} alone', time: formatDuration(summary.soloMs) }),
            summary.movies > 0 && t('WATCH_STATS_MOVIES_VALUE', { defaultValue: 'movies: {{number}}', number: summary.movies }),
            summary.episodes > 0 && t('WATCH_STATS_EPISODES_VALUE', { defaultValue: 'episodes: {{number}}', number: summary.episodes }),
        ].filter(Boolean);
        return [formatDay(day, i18n.language), ...parts].join(' · ');
    };

    return (
        <section className={styles.card}>
            <h3>{t('WATCH_STATS_EVERY_DAY', { defaultValue: 'Every day of {{year}}', year })}</h3>
            <div className={styles.heatmap} role={'img'} aria-label={t('WATCH_STATS_HEATMAP', { defaultValue: 'Days watched in {{year}}. The monthly table below has the numbers.', year })}
                onMouseLeave={() => setPointed(null)}>
                {months.map((month) => (
                    <span key={month} className={styles.month} style={{ gridColumnStart: columnOf(month) }}>{formatMonth(month, i18n.language)}</span>
                ))}
                {dates.map((day, index) => {
                    const { partyMs = 0, soloMs = 0 } = days[day] ?? {};
                    const column = Math.floor((offset + index) / WEEK) + 1;
                    return (
                        <span
                            key={day}
                            className={classNames(styles.square, {
                                [styles.alone]: partyMs === 0 && soloMs > 0,
                                [styles[`together${levelOf(partyMs)}`]]: partyMs > 0,
                                [styles.now]: day === today,
                            })}
                            style={{ gridColumn: column, gridRow: (offset + index) % WEEK + 2, animationDelay: `${column * 12}ms` }}
                            onMouseEnter={() => setPointed(day)}
                        />
                    );
                })}
            </div>
            <div className={styles.heatmapFooter}>
                <span>{pointed === null ? t('WATCH_STATS_HOVER', { defaultValue: 'Point at a day to see it' }) : describe(pointed)}</span>
                <span className={styles.legend}>
                    <i className={classNames(styles.square, styles.alone)} />{t('WATCH_STATS_ALONE', { defaultValue: 'Alone' })}
                    <i className={classNames(styles.square, styles.together0)} />
                    <i className={classNames(styles.square, styles.together1)} />
                    <i className={classNames(styles.square, styles.together2)} />{t('WATCH_STATS_TOGETHER_MORE', { defaultValue: 'Together, less to more' })}
                </span>
            </div>
        </section>
    );
}
