import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Update } from './model';
import styles from './updateNotice.less';

export function DownloadLink({ update }: { update: Update }) {
    const { t } = useTranslation();
    return (
        <a className={styles.download} href={update.address} target={'_blank'} rel={'noreferrer'}>
            {t('WATCH_PARTY_UPDATE_DOWNLOAD', { defaultValue: 'Download' })}
        </a>
    );
}

// Offers a newer Windows app in a corner. "Later" lasts until the app starts again.
export default function UpdateNotice({ update }: { update: Update }) {
    const { t } = useTranslation();
    const [dismissed, setDismissed] = useState<number | null>(null);
    if (dismissed === update.version) return null;
    return (
        <aside className={styles.notice} role={'status'}>
            <strong>{t('WATCH_PARTY_UPDATE', { defaultValue: 'Stremio Party {{version}} is ready', version: update.version })}</strong>
            <p>{t('WATCH_PARTY_UPDATE_HOW', { defaultValue: 'Download the ZIP, close Stremio, then replace your folder with the new one.' })}</p>
            <div className={styles.actions}>
                <button type={'button'} onClick={() => setDismissed(update.version)}>{t('WATCH_PARTY_UPDATE_LATER', { defaultValue: 'Later' })}</button>
                <DownloadLink update={update} />
            </div>
        </aside>
    );
}
