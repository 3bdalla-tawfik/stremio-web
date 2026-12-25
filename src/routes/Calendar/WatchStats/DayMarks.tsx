import React from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '@stremio/stremio-icons/react';
import type { DaySummary } from 'stremio/watchStats/model';
import { PeopleIcon } from './Icons';
import { formatDuration } from './format';
import styles from './stats.less';

// Parties and titles watched on one day of the calendar.
export default function DayMarks({ summary }: { summary: DaySummary }) {
    const { t } = useTranslation();
    const { day, partyMs, soloMs, parties, movies, episodes } = summary;
    const titles = movies + episodes;
    const delay = { animationDelay: `${Number(day.slice(-2)) * 18}ms` };
    const partyLabel = t('WATCH_STATS_DAY_PARTIES', { defaultValue: 'Parties: {{number}} · {{time}} together', number: parties, time: formatDuration(partyMs) });
    const titleLabel = t('WATCH_STATS_DAY_TITLES', {
        defaultValue: 'Movies: {{movies}} · Episodes: {{episodes}} · {{time}} watched', movies, episodes, time: formatDuration(partyMs + soloMs),
    });
    return (
        <span className={styles.marks}>
            {parties > 0 && (
                <span className={styles.partyMark} style={delay} role={'img'} title={partyLabel} aria-label={partyLabel}>
                    <PeopleIcon className={styles.markIcon} />{parties}
                </span>
            )}
            {titles > 0 && (
                <span className={styles.titleMark} style={delay} role={'img'} title={titleLabel} aria-label={titleLabel}>
                    <Icon className={styles.markIcon} name={'play'} />{titles}
                </span>
            )}
        </span>
    );
}
