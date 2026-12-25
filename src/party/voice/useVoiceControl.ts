import { useEffect, useState } from 'react';
import useLiveRef from 'stremio/common/useLiveRef';
import { useParty } from '../PartyProvider';
import type usePartyPlayback from '../usePartyPlayback';
import { VOICE, followConversation, newTrack, speakingFor, trackVoice, type Conversation } from './model';
import useVoiceVolume from './useVoiceVolume';
import { followVoice } from './voiceFeed';

// Lowers this person's volume while others talk. On the host's PC it also pauses the party during longer talk.
export default function useVoiceControl(video: Parameters<typeof useVoiceVolume>[0], playback: ReturnType<typeof usePartyPlayback>) {
    const { voice } = useParty();
    const lowering = playback.active && voice.lowerVolume;
    const pausing = playback.active && playback.isHost && voice.pause;
    const listening = lowering || pausing;
    const [othersTalking, setOthersTalking] = useState(false);
    const latest = useLiveRef({ voice, playback, pausing });

    useEffect(() => {
        if (!listening) return;
        let others = newTrack(performance.now());
        let conversation: Conversation = { track: others, handled: false };
        let speaker = '';

        const stop = followVoice((status) => {
            const now = performance.now();
            // Without a connection nobody is heard, so the volume and the movie return to normal.
            const { voice: settings, playback: party, pausing: canPause } = latest.current;
            const hearsOthers = status?.others === true;
            const hearsSelf = status?.self === true;
            others = trackVoice(others, hearsOthers, now);
            speaker = status?.people.find(({ speaking }) => speaking)?.name ?? speaker;
            setOthersTalking(speakingFor(others, now) >= VOICE.attackMs);

            const next = followConversation(
                { ...conversation, track: trackVoice(conversation.track, hearsOthers || hearsSelf, now) },
                { playing: party.paused === false, pausedForTalk: party.pausedForTalk }, settings, now,
            );
            conversation = next.conversation;
            if (!canPause) return;
            if (next.action === 'pause' && party.pauseForTalk(speaker)) conversation.handled = true;
            if (next.action === 'resume') party.request(true);
        });
        return () => {
            stop();
            setOthersTalking(false);
        };
    }, [listening, latest]);

    return useVoiceVolume(video, lowering && othersTalking ? voice.volume / 100 : 1);
}
