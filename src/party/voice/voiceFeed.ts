import backgroundInterval from 'stremio/common/backgroundInterval';
import { VOICE, type VoiceStatus } from './model';
import { readVoiceStatus } from './voiceStatus';

// The status is null while the launcher does not answer.
type Listener = (status: VoiceStatus | null) => void;

const listeners = new Set<Listener>();
let stopTimer: (() => void) | null = null;
let reading = false;
let retryAt = 0;

async function poll() {
    if (reading) return;
    reading = true;
    const status = performance.now() < retryAt ? null : await readVoiceStatus();
    reading = false;
    const now = performance.now();
    if (status === null && now >= retryAt) retryAt = now + VOICE.retryMs;
    listeners.forEach((listener) => listener(status));
}

// Asks the launcher who is talking while anyone listens. All listeners share the same requests.
export function followVoice(listener: Listener) {
    listeners.add(listener);
    stopTimer ??= backgroundInterval(() => void poll(), VOICE.pollMs);
    return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        stopTimer?.();
        stopTimer = null;
    };
}
