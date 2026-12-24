import { useEffect, useState } from 'react';
import useLiveRef from 'stremio/common/useLiveRef';
import { useParty } from '../PartyProvider';
import type usePartyPlayback from '../usePartyPlayback';
import { VOICE, followConversation, newTrack, speakingFor, trackVoice, type Conversation } from './model';
import useVoiceVolume from './useVoiceVolume';
import { readVoiceStatus } from './voiceStatus';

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
        let stopped = false;
        let reading = false;
        let retryAt = 0;
        let others = newTrack(performance.now());
        let conversation: Conversation = { track: others, handled: false };

        const listen = async () => {
            if (reading) return;
            reading = true;
            const status = performance.now() < retryAt ? null : await readVoiceStatus();
            reading = false;
            if (stopped) return;
            const now = performance.now();
            if (status === null && now >= retryAt) retryAt = now + VOICE.retryMs;

            // Without a connection nobody is heard, so the volume and the movie return to normal.
            const { voice: settings, playback: party, pausing: canPause } = latest.current;
            const hearsOthers = status?.others === true;
            const hearsSelf = status?.self === true;
            others = trackVoice(others, hearsOthers, now);
            setOthersTalking(speakingFor(others, now) >= VOICE.attackMs);

            const next = followConversation(
                { ...conversation, track: trackVoice(conversation.track, hearsOthers || hearsSelf, now) },
                { playing: party.paused === false, pausedForTalk: party.pausedForTalk }, settings, now,
            );
            conversation = next.conversation;
            if (!canPause) return;
            if (next.action === 'pause' && party.pauseForTalk()) conversation.handled = true;
            if (next.action === 'resume') party.request(true);
        };

        const timer = window.setInterval(() => void listen(), VOICE.pollMs);
        return () => {
            stopped = true;
            window.clearInterval(timer);
            setOthersTalking(false);
        };
    }, [listening, latest]);

    return useVoiceVolume(video, lowering && othersTalking ? voice.volume / 100 : 1);
}
