import { useEffect } from 'react';
import { useProfile } from 'stremio/common';
import backgroundInterval from 'stremio/common/backgroundInterval';
import useLiveRef from 'stremio/common/useLiveRef';
import { MEMBER, guestOnline, hostOnline, type Media, type PlaybackState } from 'stremio/party/model';
import { useParty } from 'stremio/party/PartyProvider';
import { STATS } from './model';
import { recordSample } from './storage';

type Party = ReturnType<typeof useParty>;

function countPeople({ room, members, now }: Party) {
    if (room === null) return 0;
    return Object.entries(members).filter(([uid, member]) => member.status === MEMBER.active &&
        (uid === room.host ? hostOnline(member, now(), room.hostSince) : guestOnline(member, now()))).length;
}

// Adds up what this person really watches: nothing counts while the video is paused or loading.
export default function useWatchRecorder(video: PlaybackState, media: Media | null, inParty: boolean) {
    const userId = useProfile().auth?.user._id;
    const party = useParty();
    const latest = useLiveRef({ video, media, inParty, party });

    useEffect(() => {
        if (!userId) return;
        let recordedAt = Date.now();
        const record = () => {
            const { video: state, media: watched, inParty: together, party: current } = latest.current;
            const now = Date.now();
            const ms = Math.max(0, Math.min(now - recordedAt, STATS.maxTickMs));
            recordedAt = now;
            if (!state.loaded || state.paused !== false || state.buffering || ms === 0) return;
            recordSample(userId, {
                at: new Date(now),
                ms,
                media: watched,
                party: together && current.code !== null ? { code: current.code, people: countPeople(current) } : null,
            });
        };
        const stop = backgroundInterval(record, STATS.tickMs);
        return () => {
            stop();
            record();
        };
    }, [userId, latest]);
}
