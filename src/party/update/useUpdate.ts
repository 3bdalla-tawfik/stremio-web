import { useEffect, useState } from 'react';
import { logPartyFailure } from '../firebaseRoom';
import { UPDATE, findUpdate, readVersion, type Update } from './model';

// Null outside the Windows app.
export const ownVersion = readVersion(process.env.PARTY_VERSION);

function getProjectId(): string | null {
    const config = process.env.PARTY_FIREBASE_CONFIG;
    return config ? JSON.parse(config).projectId ?? null : null;
}

// Looks for a newer Windows app at the start and a few times a day.
export default function useUpdate() {
    const [update, setUpdate] = useState<Update | null>(null);
    useEffect(() => {
        const projectId = getProjectId();
        if (ownVersion === null || projectId === null) return;
        let active = true;
        const check = () => findUpdate(projectId, ownVersion)
            .then((found) => { if (active) setUpdate(found); })
            // Being offline is no reason to bother anyone. The next check follows.
            .catch((failure) => logPartyFailure('update check', failure));
        void check();
        const timer = window.setInterval(() => void check(), UPDATE.checkMs);
        return () => {
            active = false;
            window.clearInterval(timer);
        };
    }, []);
    return update;
}
