import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParty } from './PartyProvider';
import { PARTY, countdownAt, notReady, openReadyCheck } from './model';
import styles from './readyCheck.less';

// The player reads mouse presses as playback gestures.
const keepFromPlayer = (event: React.MouseEvent) => event.stopPropagation();

function Countdown() {
    const { room, now } = useParty();
    const playback = room?.playback;
    const [number, setNumber] = useState<number | null>(null);

    useEffect(() => {
        if (!playback) return;
        const update = () => {
            const next = countdownAt(playback, now());
            setNumber(next);
            return next !== null;
        };
        if (!update()) return;
        const timer = window.setInterval(() => { if (!update()) window.clearInterval(timer); }, PARTY.tickMs);
        return () => window.clearInterval(timer);
    }, [playback, now]);

    return number === null ? null : <p key={number} className={styles.number} role={'status'}>{number}</p>;
}

// Asks everyone in the player whether they are ready, then counts down to the start.
export default function ReadyCheck({ onStart }: { onStart: () => void }) {
    const { t } = useTranslation();
    const { room, uid, isHost, members, connected, now, answerReady } = useParty();
    const check = room ? openReadyCheck(room) : null;
    if (!room || !check || uid === null) return <Countdown />;

    const waiting = notReady(members, room.host, check, now());
    const names = waiting.map((guest) => guest === uid ? t('WATCH_PARTY_READY_YOU', { defaultValue: 'you' }) :
        members[guest].name || t('WATCH_PARTY_SOMEONE', { defaultValue: 'Someone' })).join(', ');
    const answered = !isHost && members[uid]?.ready === check.at;
    return (
        <section className={styles.card} aria-label={t('WATCH_PARTY_READY_TITLE', { defaultValue: 'Ready to start?' })}
            onMouseDown={keepFromPlayer} onClick={keepFromPlayer} onDoubleClick={keepFromPlayer}>
            <h3>{t('WATCH_PARTY_READY_TITLE', { defaultValue: 'Ready to start?' })}</h3>
            <p role={'status'}>{waiting.length === 0 ? t('WATCH_PARTY_READY_ALL', { defaultValue: 'Everyone is ready' }) :
                t('WATCH_PARTY_READY_WAITING', { defaultValue: 'Waiting for {{names}}', names })}</p>
            {isHost ? (
                <button type={'button'} disabled={!connected} onClick={onStart}>{t('WATCH_PARTY_READY_START', { defaultValue: 'Start now' })}</button>
            ) : (
                <button type={'button'} disabled={!connected || answered} onClick={answerReady}>
                    {answered ? t('WATCH_PARTY_READY_DONE', { defaultValue: 'You are ready' }) : t('WATCH_PARTY_READY_ANSWER', { defaultValue: 'I am ready' })}
                </button>
            )}
        </section>
    );
}
