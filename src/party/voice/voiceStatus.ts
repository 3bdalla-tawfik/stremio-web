import { logPartyFailure } from '../firebaseRoom';
import { VOICE, parseVoiceStatus } from './model';

// Only the Windows launcher answers these requests. Everywhere else the result is null.
async function request(method: 'GET' | 'POST') {
    try {
        const response = await fetch(VOICE.path, { method, cache: 'no-store' });
        if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) return null;
        return parseVoiceStatus(await response.json());
    } catch (failure) {
        logPartyFailure('Discord voice', failure);
        return null;
    }
}

export const readVoiceStatus = () => request('GET');
export const connectDiscord = () => request('POST');
