import { useEffect } from 'react';
import { usePlatform, useProfile } from 'stremio/common';
import backgroundInterval from 'stremio/common/backgroundInterval';
import { STATS } from './model';
import { syncWatchStats } from './sync';

// Syncs when the app opens, every hour, and when it closes. Closing may cut the last one off; the next opening catches up.
export default function WatchStatsSync() {
    const userId = useProfile().auth?.user._id;
    const { windowClosed } = usePlatform().shell.state;

    useEffect(() => {
        if (!userId) return;
        const sync = () => { void syncWatchStats(userId); };
        sync();
        const stop = backgroundInterval(sync, STATS.syncMs);
        window.addEventListener('pagehide', sync);
        return () => {
            stop();
            window.removeEventListener('pagehide', sync);
        };
    }, [userId]);

    useEffect(() => {
        if (userId && windowClosed) void syncWatchStats(userId);
    }, [userId, windowClosed]);

    return null;
}
