import { useCallback, useEffect, useState } from 'react';
import { VOICE, VOICE_STATE, type VoiceState } from './model';
import { connectDiscord, readVoiceStatus } from './voiceStatus';

// Follows the launcher's Discord connection while active. The state is null where the launcher is missing.
export default function useDiscordConnection(active: boolean) {
    const [state, setState] = useState<VoiceState | null>(null);

    useEffect(() => {
        if (!active) return;
        let timer: number | undefined;
        let stopped = false;
        let supported = false;
        const check = async () => {
            const status = await readVoiceStatus();
            if (stopped) return;
            supported = supported || status !== null;
            if (!supported) return;
            setState(status?.state ?? VOICE_STATE.failed);
            timer = window.setTimeout(() => void check(), VOICE.statusMs);
        };
        void check();
        return () => {
            stopped = true;
            window.clearTimeout(timer);
            setState(null);
        };
    }, [active]);

    const connect = useCallback(async () => {
        const status = await connectDiscord();
        setState(status?.state ?? VOICE_STATE.failed);
    }, []);

    return { state, connect };
}
