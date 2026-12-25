import { useEffect, useState } from 'react';
import type { WatchLog } from './model';
import { onStatsChange, readWatchLog } from './storage';

// The account's history from all its PCs, kept current.
export default function useWatchLog(userId: string | undefined): WatchLog {
    const [log, setLog] = useState<WatchLog>({});
    useEffect(() => {
        if (!userId) {
            setLog({});
            return;
        }
        const update = () => setLog(readWatchLog(userId));
        update();
        return onStatsChange(update);
    }, [userId]);
    return log;
}
