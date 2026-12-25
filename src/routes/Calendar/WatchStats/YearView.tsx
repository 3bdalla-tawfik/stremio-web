import React, { useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import Icon from '@stremio/stremio-icons/react';
import { useParty } from 'stremio/party/PartyProvider';
import {
    nextGoal, summarizeDays, summarizeYear, toMinutes, yearOf, type DaySummary, type PartyLog, type Streak, type WatchLog,
} from 'stremio/watchStats/model';
import CountUp from './CountUp';
import Heatmap from './Heatmap';
import { FlameIcon, PeopleIcon } from './Icons';
import { formatDay, formatDuration, formatMonth } from './format';
import styles from './stats.less';

const MAX_FACES = 8;
const MONTH_LENGTH = 'YYYY-MM'.length;

type Props = { log: WatchLog; streak: Streak; today: string; onClose: () => void };

const Tile = ({ value, label }: { value: number; label: string }) => (
    <div className={styles.tile}>
        <small>{label}</small>
        <strong><CountUp value={value} /></strong>
    </div>
);

type RecordProps = { label: string; party: PartyLog | null; value: (party: PartyLog) => string; children: (party: PartyLog) => React.ReactNode };

function PartyRecord({ label, party, value, children }: RecordProps) {
    const { t, i18n } = useTranslation();
    return (
        <div className={classNames(styles.record, { [styles.empty]: party === null })}>
            <small>{label}</small>
            <strong>{party === null ? '–' : value(party)}</strong>
            {party !== null && children(party)}
            <small>{party === null ? t('WATCH_STATS_NO_RECORD', { defaultValue: 'Your next party sets it' }) : formatDay(party.day, i18n.language)}</small>
        </div>
    );
}

const Faces = ({ people }: { people: number }) => (
    <span className={styles.faces} aria-hidden={true}>
        {Array.from({ length: Math.min(people, MAX_FACES) }, (_, index) => <i key={index} style={{ animationDelay: `${300 + index * 60}ms` }} />)}
    </span>
);

const Length = ({ share }: { share: number }) => (
    <span className={styles.length} aria-hidden={true}><i style={{ width: `${Math.max(4, share * 100)}%` }} /></span>
);

function sumMonths(days: DaySummary[]) {
    const months = new Map<string, Omit<DaySummary, 'day'>>();
    days.forEach(({ day, ...summary }) => {
        const month = day.slice(0, MONTH_LENGTH);
        const known = months.get(month);
        months.set(month, known === undefined ? summary : {
            partyMs: known.partyMs + summary.partyMs,
            soloMs: known.soloMs + summary.soloMs,
            parties: known.parties + summary.parties,
            movies: known.movies + summary.movies,
            episodes: known.episodes + summary.episodes,
        });
    });
    return Array.from(months).sort(([left], [right]) => left.localeCompare(right));
}

export default function YearView({ log, streak, today, onClose }: Props) {
    const { t, i18n } = useTranslation();
    const party = useParty();
    const dialog = useRef<HTMLDialogElement>(null);
    const thisYear = yearOf(today);
    const [year, setYear] = useState(thisYear);
    const years = Array.from(new Set([...Object.keys(log), thisYear])).sort();
    const totals = useMemo(() => summarizeYear(log, year), [log, year]);
    const days = useMemo(() => summarizeDays(log, year), [log, year]);
    const months = useMemo(() => sumMonths(Object.values(days)), [days]);
    const goal = nextGoal(streak.current);
    const watchedMs = totals.partyMs + totals.soloMs;
    const title = t('WATCH_STATS_TITLE', { defaultValue: 'Your year together' });
    const together = t('WATCH_STATS_TOGETHER', { defaultValue: 'Together' });
    const alone = t('WATCH_STATS_ALONE', { defaultValue: 'Alone' });
    const parties = t('WATCH_STATS_PARTIES', { defaultValue: 'Parties' });
    const movies = t('WATCH_STATS_MOVIES', { defaultValue: 'Movies' });
    const episodes = t('WATCH_STATS_EPISODES', { defaultValue: 'Episodes' });
    const peopleValue = ({ people }: PartyLog) => t('WATCH_STATS_PEOPLE', { defaultValue: '{{number}} people', number: people });
    const lengthValue = ({ ms }: PartyLog) => formatDuration(ms);
    const lengthBar = ({ ms }: PartyLog) => <Length share={ms / (totals.longest?.ms ?? ms)} />;

    useEffect(() => { dialog.current?.showModal(); }, []);

    const startParty = () => {
        dialog.current?.close();
        party.open();
    };

    return (
        <dialog ref={dialog} className={styles.dialog} aria-label={title} onClose={onClose}
            onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}>
            <div className={styles.page}>
                <header className={styles.header}>
                    <h2>{title}</h2>
                    <div className={styles.years}>
                        {years.map((entry) => (
                            <button key={entry} type={'button'} aria-pressed={entry === year} onClick={() => setYear(entry)}>{entry}</button>
                        ))}
                    </div>
                    <button type={'button'} className={styles.close} title={t('BUTTON_CLOSE')} aria-label={t('BUTTON_CLOSE')} onClick={() => dialog.current?.close()}>
                        <Icon className={styles.closeIcon} name={'close'} />
                    </button>
                </header>

                <section className={styles.lead}>
                    <div className={styles.hero}>
                        <strong><CountUp value={toMinutes(totals.partyMs)} /></strong>
                        <span>{t('WATCH_STATS_MINUTES_TOGETHER', { defaultValue: 'minutes together' })}</span>
                        <div className={styles.split} role={'img'} aria-label={`${together} ${formatDuration(totals.partyMs)}, ${alone} ${formatDuration(totals.soloMs)}`}>
                            {totals.partyMs > 0 && <i className={styles.togetherPart} style={{ flexGrow: totals.partyMs / watchedMs }} />}
                            {totals.soloMs > 0 && <i className={styles.alonePart} style={{ flexGrow: totals.soloMs / watchedMs }} />}
                        </div>
                        <p className={styles.splitLegend}>
                            <span><i className={styles.togetherPart} />{together} {t('WATCH_STATS_MINUTES', { defaultValue: '{{minutes}} min', minutes: toMinutes(totals.partyMs).toLocaleString() })}</span>
                            <span><i className={styles.alonePart} />{alone} {t('WATCH_STATS_MINUTES', { defaultValue: '{{minutes}} min', minutes: toMinutes(totals.soloMs).toLocaleString() })}</span>
                        </p>
                    </div>
                    <div className={styles.streakCard}>
                        <FlameIcon className={classNames(styles.flame, styles.big, { [styles.lit]: streak.current > 0 })} />
                        <div>
                            <strong>{t('WATCH_STATS_STREAK', { defaultValue: '{{days}}-day party streak', days: streak.current })}</strong>
                            <small>{t('WATCH_STATS_BEST', { defaultValue: 'Best: {{days}}', days: streak.best })}</small>
                            {goal !== null && (
                                <>
                                    <span className={styles.length} aria-hidden={true}><i style={{ width: `${streak.current / goal * 100}%` }} /></span>
                                    <small>{t('WATCH_STATS_GOAL', { defaultValue: 'Next goal: {{days}} days', days: goal })}</small>
                                </>
                            )}
                        </div>
                    </div>
                </section>

                <section className={styles.tiles}>
                    <Tile value={totals.parties} label={parties} />
                    <Tile value={totals.movies} label={movies} />
                    <Tile value={totals.episodes} label={episodes} />
                    <Tile value={toMinutes(watchedMs)} label={t('WATCH_STATS_MINUTES_TOTAL', { defaultValue: 'Minutes in total' })} />
                </section>

                <section className={styles.records}>
                    <PartyRecord label={t('WATCH_STATS_LARGEST', { defaultValue: 'Largest party' })} party={totals.largest} value={peopleValue}>
                        {({ people }) => <Faces people={people} />}
                    </PartyRecord>
                    <PartyRecord label={t('WATCH_STATS_SMALLEST', { defaultValue: 'Smallest party' })} party={totals.smallest} value={peopleValue}>
                        {({ people }) => <Faces people={people} />}
                    </PartyRecord>
                    <PartyRecord label={t('WATCH_STATS_LONGEST', { defaultValue: 'Longest party' })} party={totals.longest} value={lengthValue}>{lengthBar}</PartyRecord>
                    <PartyRecord label={t('WATCH_STATS_SHORTEST', { defaultValue: 'Shortest party' })} party={totals.shortest} value={lengthValue}>{lengthBar}</PartyRecord>
                </section>

                <Heatmap year={year} days={days} today={today} />

                {months.length > 0 && (
                    <details className={styles.card}>
                        <summary>{t('WATCH_STATS_BY_MONTH', { defaultValue: 'Month by month' })}</summary>
                        <table>
                            <thead>
                                <tr>
                                    <th scope={'col'}>{t('WATCH_STATS_MONTH', { defaultValue: 'Month' })}</th>
                                    {[together, alone, parties, movies, episodes].map((name) => <th key={name} scope={'col'}>{name}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {months.map(([month, summary]) => (
                                    <tr key={month}>
                                        <th scope={'row'}>{formatMonth(`${month}-01`, i18n.language)}</th>
                                        <td>{formatDuration(summary.partyMs)}</td>
                                        <td>{formatDuration(summary.soloMs)}</td>
                                        <td>{summary.parties}</td>
                                        <td>{summary.movies}</td>
                                        <td>{summary.episodes}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </details>
                )}

                <button type={'button'} className={styles.primary} onClick={startParty}>
                    <PeopleIcon className={styles.primaryIcon} />
                    {party.code === null ? t('WATCH_STATS_START_PARTY', { defaultValue: 'Start a watch party' }) :
                        t('WATCH_STATS_OPEN_PARTY', { defaultValue: 'Open your party' })}
                </button>
            </div>
        </dialog>
    );
}
