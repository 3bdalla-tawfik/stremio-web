import { useEffect } from 'react';
import backgroundInterval from 'stremio/common/backgroundInterval';
import useLiveRef from 'stremio/common/useLiveRef';
import { logPartyFailure } from '../firebaseRoom';
import { validCode } from '../model';
import { JOIN_LINK } from './model';

type Answer = { launcher: boolean; code: string | null };

// Takes the party that a link opened. Only the Windows launcher answers with JSON.
async function takeLinkedParty(): Promise<Answer> {
    const response = await fetch(JOIN_LINK.path, { method: 'DELETE', cache: 'no-store' });
    if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) return { launcher: false, code: null };
    const { code } = await response.json();
    return { launcher: true, code: typeof code === 'string' && validCode(code) ? code : null };
}

// Reports each party opened from a link, such as Watch together on Discord, once.
export default function useJoinLink(onCode: (code: string) => void) {
    const report = useLiveRef(onCode);
    useEffect(() => {
        let asking = false;
        const ask = async () => {
            if (asking) return;
            asking = true;
            try {
                const { launcher, code } = await takeLinkedParty();
                if (!launcher) stop();
                if (code !== null) report.current(code);
            } catch (failure) {
                logPartyFailure('read party link', failure);
            } finally {
                asking = false;
            }
        };
        const stop = backgroundInterval(() => void ask(), JOIN_LINK.pollMs);
        return stop;
    }, [report]);
}
