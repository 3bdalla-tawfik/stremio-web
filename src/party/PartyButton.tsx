import React from 'react';
import { useTranslation } from 'react-i18next';
import { useParty } from './PartyProvider';
import styles from './partyButton.less';

// Opens the Watch Party dialog from any navigation bar. The dot marks an active party.
export default function PartyButton({ onOpen }: { onOpen?: () => void }) {
    const { t } = useTranslation();
    const { code, open } = useParty();
    return (
        <button type={'button'} className={styles.partyButton} onClick={onOpen ?? (() => open())}>
            {t('WATCH_PARTY_TITLE', { defaultValue: 'Watch Party' })}{code ? ' •' : ''}
        </button>
    );
}
