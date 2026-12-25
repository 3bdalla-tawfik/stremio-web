import React, { useState } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import Icon from '@stremio/stremio-icons/react';
import { STATS, addDays, dayKey, partyStreak, summarizeYear, toMinutes, yearOf, type Streak, type WatchLog } from 'stremio/watchStats/model';
import CountUp from './CountUp';
import { FlameIcon } from './Icons';
import YearView from './YearView';
import { formatWeekday } from './format';
import styles from './stats.less';

function useStreakNudge({ current, doneToday }: Streak) {
    const { t } = useTranslation();
    if (doneToday) return t('WATCH_STATS_DONE_TODAY', { defaultValue: 'Today counts. Same time tomorrow?' });
    if (current > 0) return t('WATCH_STATS_KEEP_STREAK', { defaultValue: 'Watch together today to keep it alive' });
    return t('WATCH_STATS_START_STREAK', { defaultValue: 'Watch {{minutes}} minutes with a friend to start one', minutes: toMinutes(STATS.countsAfterMs) });
}

// The party streak and this year's totals above the calendar. Opens the year view.
export default function StatsStrip({ log }: { log: WatchLog }) {
    const { t, i18n } = useTranslation();
    const [open, setOpen] = useState(false);
    const today = dayKey(new Date());
    const streak = partyStreak(log, today);
    const nudge = useStreakNudge(streak);
    const year = summarizeYear(log, yearOf(today));
    const week = Array.from({ length: STATS.weekDays }, (_, index) => addDays(today, index - STATS.weekDays + 1));
    const isPartyDay = (day: string) => (log[yearOf(day)]?.days[day]?.party ?? 0) >= STATS.countsAfterMs;

    return (
        <>
            <button type={'button'} className={styles.strip} aria-haspopup={'dialog'} onClick={() => setOpen(true)}>
                <FlameIcon className={classNames(styles.flame, { [styles.lit]: streak.current > 0 })} />
                <span className={styles.streakText}>
                    <strong>{t('WATCH_STATS_STREAK', { defaultValue: '{{days}}-day party streak', days: streak.current })}</strong>
                    <small>{nudge}</small>
                </span>
                <span className={styles.week} aria-hidden={true}>
                    {week.map((day) => (
                        <span key={day} className={classNames(styles.weekDay, { [styles.done]: isPartyDay(day), [styles.now]: day === today })}>
                            {formatWeekday(day, i18n.language)}
                        </span>
                    ))}
                </span>
                <span className={styles.figure}>
                    <strong><CountUp value={year.parties} /></strong>
                    <small>{t('WATCH_STATS_PARTIES_YEAR', { defaultValue: 'parties this year' })}</small>
                </span>
                <span className={styles.figure}>
                    <strong><CountUp value={toMinutes(year.partyMs)} /></strong>
                    <small>{t('WATCH_STATS_MINUTES_TOGETHER', { defaultValue: 'minutes together' })}</small>
                </span>
                <span className={styles.more}>
                    {t('WATCH_STATS_YEAR_VIEW', { defaultValue: 'Your year' })}
                    <Icon className={styles.moreIcon} name={'chevron-forward'} />
                </span>
            </button>
            {open && <YearView log={log} streak={streak} today={today} onClose={() => setOpen(false)} />}
        </>
    );
}
