import React from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '@stremio/stremio-icons/react';
import Button from 'stremio/components/Button';
import styles from './Actions.less';

type Props = {
    disabled: boolean,
    onClick: () => void,
};

const ShareToDiscord = ({ disabled, onClick }: Props) => {
    const { t } = useTranslation();
    const label = t('WATCH_PARTY_BOT_SHARE', { defaultValue: 'Share to Discord' });

    return (
        <Button className={styles['button']} title={label} aria-label={label} disabled={disabled} onClick={onClick}>
            <Icon className={styles['icon']} name={'share'} />
            <div className={styles['label']}>{label}</div>
        </Button>
    );
};

export default ShareToDiscord;
