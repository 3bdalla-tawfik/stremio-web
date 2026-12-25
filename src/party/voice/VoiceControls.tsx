import React from 'react';
import { useTranslation } from 'react-i18next';
import { VOICE, type VoiceSettings } from './model';
import styles from './voice.less';

type Props = { settings: VoiceSettings; isHost: boolean; onChange: (changes: Partial<VoiceSettings>) => void };

// Party settings that react to talk. Use inside DiscordPanel.
export default function VoiceControls({ settings, isHost, onChange }: Props) {
    const { t } = useTranslation();
    const pausing = isHost && settings.pause;

    return (
        <>
            <label>
                {t('WATCH_PARTY_VOICE_LOWER', { defaultValue: 'Lower my movie volume' })}
                <input type={'checkbox'} role={'switch'} checked={settings.lowerVolume} onChange={(event) => onChange({ lowerVolume: event.currentTarget.checked })} />
            </label>
            {settings.lowerVolume && (
                <label className={styles.option}>
                    {t('WATCH_PARTY_VOICE_VOLUME', { defaultValue: 'Volume while talking' })}
                    <select value={settings.volume} onChange={(event) => onChange({ volume: Number(event.currentTarget.value) })}>
                        {VOICE.volumeChoices.map((percent) => (
                            <option key={percent} value={percent}>{t('WATCH_PARTY_VOICE_PERCENT', { defaultValue: '{{percent}}%', percent })}</option>
                        ))}
                    </select>
                </label>
            )}
            {isHost && (
                <label>
                    {t('WATCH_PARTY_VOICE_PAUSE', { defaultValue: 'Pause the movie for everyone' })}
                    <input type={'checkbox'} role={'switch'} checked={settings.pause} onChange={(event) => onChange({ pause: event.currentTarget.checked })} />
                </label>
            )}
            {pausing && (
                <>
                    <label className={styles.option}>
                        {t('WATCH_PARTY_VOICE_PAUSE_AFTER', { defaultValue: 'After talking for' })}
                        <select value={settings.pauseAfterSeconds} onChange={(event) => onChange({ pauseAfterSeconds: Number(event.currentTarget.value) })}>
                            {VOICE.pauseChoices.map((seconds) => (
                                <option key={seconds} value={seconds}>{t('WATCH_PARTY_BUFFER_SECONDS', { defaultValue: '{{seconds}} s', seconds })}</option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.option}>
                        {t('WATCH_PARTY_VOICE_RESUME', { defaultValue: 'Resume when they stop' })}
                        <input type={'checkbox'} role={'switch'} checked={settings.resume} onChange={(event) => onChange({ resume: event.currentTarget.checked })} />
                    </label>
                </>
            )}
        </>
    );
}
