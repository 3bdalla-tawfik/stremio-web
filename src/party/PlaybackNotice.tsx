import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import useToast from 'stremio/common/Toast/useToast';
import { useParty } from './PartyProvider';
import { COMMAND, NOTICE, STATUS, cutDifference, formatLength, pausedForTalk, playbackOn, resumeNotice, type Room } from './model';
import styles from './playbackNotice.less';

const TOAST_MS = 3000;
const CUT_TOAST_MS = 10000;

// Tells everyone in the player why the movie is paused, who started it again, and when their video is another cut.
export default function PlaybackNotice() {
    const { t } = useTranslation();
    const toast = useToast();
    const { room, uid, members } = useParty();
    const previous = useRef<Room | null>(null);
    const playback = room?.playback;
    const by = playback?.by;
    const person = by === undefined ? '' : members[by]?.name || t('WATCH_PARTY_SOMEONE', { defaultValue: 'Someone' });

    useEffect(() => {
        const last = previous.current;
        previous.current = room;
        if (!room || !last || last.mediaRevision !== room.mediaRevision || last.playback.revision === room.playback.revision) return;
        const notice = resumeNotice(last.playback, room.playback);
        if (notice === NOTICE.talkEnded) {
            toast.show({ type: 'info', title: t('WATCH_PARTY_TALK_ENDED', { defaultValue: 'Back to the movie' }), timeout: TOAST_MS });
        } else if (notice === NOTICE.resumed && person && by !== uid) {
            toast.show({ type: 'info', title: t('WATCH_PARTY_RESUMED_BY', { defaultValue: '{{name}} pressed play', name: person }), timeout: TOAST_MS });
        }
    }, [room, by, uid, person, toast, t]);

    const difference = room && uid !== null && uid !== room.host ?
        cutDifference(members[uid]?.video, members[room.host]?.video, room.mediaRevision) : null;
    useEffect(() => {
        if (difference === null) return;
        const time = formatLength(difference);
        toast.show({
            type: 'info',
            title: t('WATCH_PARTY_CUT_TITLE', { defaultValue: 'This is a different cut' }),
            message: difference > 0 ?
                t('WATCH_PARTY_CUT_OWN_LONGER', { defaultValue: 'Your video is {{time}} longer than the host\'s, so scenes may not match. Try another stream.', time }) :
                t('WATCH_PARTY_CUT_OWN_SHORTER', { defaultValue: 'Your video is {{time}} shorter than the host\'s, so scenes may not match. Try another stream.', time }),
            timeout: CUT_TOAST_MS,
        });
    }, [difference, toast, t]);

    if (!playback || playbackOn(playback)) return null;
    let text: string;
    if (pausedForTalk(playback)) {
        text = playback.talk?.speaker ?
            t('WATCH_PARTY_TALKING_NAME', { defaultValue: 'Paused: {{name}} is talking', name: playback.talk.speaker }) :
            t(STATUS.talking[0], { defaultValue: STATUS.talking[1] });
    } else if (playback.kind === COMMAND.pause && by !== undefined) {
        text = by === uid ? t('WATCH_PARTY_PAUSED_BY_YOU', { defaultValue: 'Paused by you' }) :
            t('WATCH_PARTY_PAUSED_BY', { defaultValue: 'Paused by {{name}}', name: person });
    } else {
        return null;
    }
    return <p className={styles.notice} role={'status'}>{text}</p>;
}
