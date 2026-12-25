import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PARTY, normalizeCode } from '../model';
import styles from '../voice/voice.less';

type Props = {
    // The connected Discord server, or null.
    server: string | null;
    // Whether there is a title to share.
    canShare: boolean;
    shared: boolean;
    disabled: boolean;
    onConnect: (code: string) => Promise<void>;
    onShare: () => void;
};

// Connects this app to a Discord server through the bot, and posts the party there.
export default function ServerPanel({ server, canShare, shared, disabled, onConnect, onShare }: Props) {
    const { t } = useTranslation();
    const codeId = useId();
    const [code, setCode] = useState('');
    const [changing, setChanging] = useState(false);

    const connect = async (event: React.FormEvent) => {
        event.preventDefault();
        await onConnect(normalizeCode(code));
        setCode('');
        setChanging(false);
    };

    return (
        <fieldset className={styles.voice} disabled={disabled}>
            {server !== null && !changing ? (
                <>
                    <div className={styles.connection}>
                        <span className={styles.connected} role={'status'}>{shared ?
                            t('WATCH_PARTY_BOT_SHARED', { defaultValue: 'Posted in {{server}}', server }) :
                            t('WATCH_PARTY_BOT_CONNECTED', { defaultValue: 'Connected to {{server}}', server })}</span>
                        <button type={'button'} onClick={() => setChanging(true)}>{t('WATCH_PARTY_BOT_CHANGE', { defaultValue: 'Change' })}</button>
                    </div>
                    <button type={'button'} disabled={!canShare} onClick={onShare}>
                        {t('WATCH_PARTY_BOT_SHARE', { defaultValue: 'Share to Discord' })}
                    </button>
                    {!canShare && <small>{t('WATCH_PARTY_BOT_PICK', { defaultValue: 'Open a movie or episode to share it.' })}</small>}
                </>
            ) : (
                <>
                    <form className={styles.connection} onSubmit={(event) => void connect(event)}>
                        <label htmlFor={codeId}>{t('WATCH_PARTY_BOT_CODE', { defaultValue: 'Code' })}</label>
                        <input id={codeId} autoComplete={'off'} spellCheck={false} value={code} onChange={(event) => setCode(event.target.value)} />
                        <button type={'submit'} disabled={normalizeCode(code).length !== PARTY.codeLength}>
                            {t('WATCH_PARTY_BOT_CONNECT', { defaultValue: 'Connect' })}
                        </button>
                    </form>
                    <small>{t('WATCH_PARTY_BOT_HINT', { defaultValue: 'Type /connect in your Discord server to get a code. Then you can post what you watch there, with a button to join.' })}</small>
                </>
            )}
        </fieldset>
    );
}
