import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { VOICE, VOICE_STATE, type VoiceSettings, type VoiceState } from './model';
import styles from './voice.less';

type Props = {
    settings: VoiceSettings;
    // Null where the Windows launcher is missing.
    state: VoiceState | null;
    isHost: boolean;
    onConnect: () => void;
    onChange: (changes: Partial<VoiceSettings>) => void;
};

const STATE_TEXT: Record<VoiceState, readonly [string, string]> = {
    [VOICE_STATE.disconnected]: ['WATCH_PARTY_DISCORD_DISCONNECTED', 'Discord not connected'],
    [VOICE_STATE.connecting]: ['WATCH_PARTY_DISCORD_CONNECTING', 'Connecting to Discord…'],
    [VOICE_STATE.authorizing]: ['WATCH_PARTY_DISCORD_AUTHORIZING', 'Click Authorize in Discord'],
    [VOICE_STATE.connected]: ['WATCH_PARTY_DISCORD_CONNECTED', 'Discord connected'],
    [VOICE_STATE.closed]: ['WATCH_PARTY_DISCORD_CLOSED', 'Open the Discord desktop app first'],
    [VOICE_STATE.refused]: ['WATCH_PARTY_DISCORD_REFUSED', 'Discord did not allow access. Accept your App Tester invite, then click Authorize.'],
    [VOICE_STATE.failed]: ['WATCH_PARTY_DISCORD_FAILED', 'Could not connect to Discord'],
};
const BUSY_STATES: readonly VoiceState[] = [VOICE_STATE.connecting, VOICE_STATE.authorizing];

export default function VoiceControls({ settings, state, isHost, onConnect, onChange }: Props) {
    const { t } = useTranslation();
    const hintId = useId();
    const pausing = isHost && settings.pause;
    const connected = state === VOICE_STATE.connected;
    const [stateKey, stateText] = STATE_TEXT[state ?? VOICE_STATE.disconnected];

    return (
        <fieldset className={styles.voice} disabled={state === null} aria-describedby={hintId}>
            <legend>{t('WATCH_PARTY_VOICE', { defaultValue: 'When people talk on Discord' })}</legend>
            {state !== null && (
                <div className={styles.connection}>
                    <span className={connected ? styles.connected : ''} role={'status'}>{t(stateKey, { defaultValue: stateText })}</span>
                    {!connected && (
                        <button type={'button'} disabled={BUSY_STATES.includes(state)} onClick={onConnect}>
                            {t('WATCH_PARTY_DISCORD_CONNECT', { defaultValue: 'Connect Discord' })}
                        </button>
                    )}
                </div>
            )}
            <label>
                <input type={'checkbox'} checked={settings.lowerVolume} onChange={(event) => onChange({ lowerVolume: event.currentTarget.checked })} />
                {t('WATCH_PARTY_VOICE_LOWER', { defaultValue: 'Lower my movie volume' })}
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
                    <input type={'checkbox'} checked={settings.pause} onChange={(event) => onChange({ pause: event.currentTarget.checked })} />
                    {t('WATCH_PARTY_VOICE_PAUSE', { defaultValue: 'Pause the movie for everyone' })}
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
                        <input type={'checkbox'} checked={settings.resume} onChange={(event) => onChange({ resume: event.currentTarget.checked })} />
                    </label>
                </>
            )}
            <small id={hintId}>{state === null ?
                t('WATCH_PARTY_VOICE_UNSUPPORTED', { defaultValue: 'Needs the Stremio Party Windows app and the Discord desktop app.' }) :
                isHost ?
                    t('WATCH_PARTY_VOICE_HOST_HINT', { defaultValue: 'Only you, the host, need to connect to pause for everyone. Your own voice counts unless you are muted. Guests connect only to lower their own volume.' }) :
                    t('WATCH_PARTY_VOICE_GUEST_HINT', { defaultValue: 'Connect only if you want your own volume lowered. The host handles pausing for everyone.' })}</small>
        </fieldset>
    );
}
