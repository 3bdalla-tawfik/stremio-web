import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { VOICE_STATE, type VoiceState } from './model';
import styles from './voice.less';

type Props = React.PropsWithChildren<{
    // Null where the Windows launcher is missing.
    state: VoiceState | null;
    hint: string;
    onConnect: () => void;
}>;

export const STATE_TEXT: Record<VoiceState, readonly [string, string]> = {
    [VOICE_STATE.disconnected]: ['WATCH_PARTY_DISCORD_DISCONNECTED', 'Discord not connected'],
    [VOICE_STATE.connecting]: ['WATCH_PARTY_DISCORD_CONNECTING', 'Connecting to Discord…'],
    [VOICE_STATE.authorizing]: ['WATCH_PARTY_DISCORD_AUTHORIZING', 'Click Authorize in Discord'],
    [VOICE_STATE.connected]: ['WATCH_PARTY_DISCORD_CONNECTED', 'Discord connected'],
    [VOICE_STATE.closed]: ['WATCH_PARTY_DISCORD_CLOSED', 'Open the Discord desktop app first'],
    [VOICE_STATE.refused]: ['WATCH_PARTY_DISCORD_REFUSED', 'Discord did not allow access. Accept your App Tester invite, then click Authorize.'],
    [VOICE_STATE.failed]: ['WATCH_PARTY_DISCORD_FAILED', 'Could not connect to Discord'],
};
const BUSY_STATES: readonly VoiceState[] = [VOICE_STATE.connecting, VOICE_STATE.authorizing];

// The Discord connection, around the settings that need it.
export default function DiscordPanel({ state, hint, onConnect, children }: Props) {
    const { t } = useTranslation();
    const hintId = useId();
    const connected = state === VOICE_STATE.connected;
    const [stateKey, stateText] = STATE_TEXT[state ?? VOICE_STATE.disconnected];

    return (
        <fieldset className={styles.voice} disabled={state === null} aria-describedby={hintId}>
            {state !== null && !connected && (
                <div className={styles.connection}>
                    <span role={'status'}>{t(stateKey, { defaultValue: stateText })}</span>
                    <button type={'button'} disabled={BUSY_STATES.includes(state)} onClick={onConnect}>
                        {t('WATCH_PARTY_DISCORD_CONNECT', { defaultValue: 'Connect Discord' })}
                    </button>
                </div>
            )}
            {children}
            <small id={hintId}>{state === null ?
                t('WATCH_PARTY_VOICE_UNSUPPORTED', { defaultValue: 'Needs the Stremio Party Windows app and the Discord desktop app.' }) : hint}</small>
        </fieldset>
    );
}
