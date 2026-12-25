import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { canTakeOver, type Member, type Room } from './model';
import styles from './handover.less';

const CHECK_MS = 5000;

type HostGoneProps = { room: Room; members: Record<string, Member>; now: () => number; disabled: boolean; floating: boolean; onTakeOver: () => void };

// Lets a guest lead the party once the host has been silent for a while.
export function HostGone({ room, members, now, disabled, floating, onTakeOver }: HostGoneProps) {
    const { t } = useTranslation();
    const host = members[room.host];
    const [gone, setGone] = useState(false);

    useEffect(() => {
        const check = () => setGone(canTakeOver(host, now(), room.hostSince));
        check();
        const timer = window.setInterval(check, CHECK_MS);
        return () => window.clearInterval(timer);
    }, [host, now, room.hostSince]);

    if (!gone) return null;
    return (
        <div className={`${styles.gone} ${floating ? styles.floating : ''}`} role={'status'}>
            <span>{t('WATCH_PARTY_HOST_GONE', { defaultValue: 'The host is away.' })}</span>
            <button type={'button'} disabled={disabled} onClick={onTakeOver}>{t('WATCH_PARTY_TAKE_OVER', { defaultValue: 'Become the host' })}</button>
        </div>
    );
}

// Makes sure that people notice when someone hands the party to them.
export function NewHostPopup({ from, onClose }: { from: string; onClose: () => void }) {
    const { t } = useTranslation();
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    return (
        <dialog ref={dialog} className={styles.popup} aria-labelledby={'watch-party-new-host'} onClose={onClose}>
            <span className={styles.crown} aria-hidden={true}>👑</span>
            <h2 id={'watch-party-new-host'}>{t('WATCH_PARTY_NEW_HOST', { defaultValue: 'You are the host now' })}</h2>
            <p>{t('WATCH_PARTY_NEW_HOST_TEXT', {
                defaultValue: '{{name}} handed the party to you. What you play, pause, skip or open now happens for everyone.', name: from,
            })}</p>
            <button type={'button'} autoFocus={true} onClick={() => dialog.current?.close()}>{t('WATCH_PARTY_NEW_HOST_OK', { defaultValue: 'Got it' })}</button>
        </dialog>
    );
}
