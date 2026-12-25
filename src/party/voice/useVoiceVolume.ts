import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import backgroundInterval from 'stremio/common/backgroundInterval';
import useLiveRef from 'stremio/common/useLiveRef';
import { VOICE, fadeVolume } from './model';

type Video = {
    state: { stream: object | null; volume: number | null; muted: boolean | null };
    setVolume: (volume: number) => void;
};

// Fades the player to a fraction of the person's volume. `volume` keeps reporting the volume they chose.
export default function useVoiceVolume(video: Video, target: number) {
    const [chosen, setChosen] = useState<number | null>(null);
    const original = useRef<number | null>(null);
    const factor = useRef(1);
    const latest = useLiveRef(video);
    const { volume: actual } = video.state;

    const remember = useCallback((volume: number | null) => {
        original.current = volume;
        setChosen(volume);
    }, []);

    useEffect(() => {
        if (factor.current === target) return;
        const stop = backgroundInterval(() => {
            const { state, setVolume } = latest.current as Video;
            const volume = original.current ?? state.volume;
            // The player unmutes whenever its volume is set, so wait until the person unmutes it.
            if (state.stream === null || volume === null || state.muted === true) return;
            if (original.current === null) remember(volume);
            factor.current = fadeVolume(factor.current, target);
            setVolume(Math.round(volume * factor.current));
            if (factor.current === target) stop();
        }, VOICE.fadeTickMs);
        return stop;
    }, [target, latest, remember]);

    // The player reports volume changes late. Switch back to its value once it matches, allowing for rounding.
    useEffect(() => {
        if (chosen !== null && actual !== null && factor.current === 1 && target === 1 && Math.abs(actual - chosen) <= 1) remember(null);
    }, [actual, chosen, target, remember]);

    // Layout cleanup runs before the player is destroyed.
    useLayoutEffect(() => () => {
        const { state, setVolume } = latest.current as Video;
        if (original.current !== null && state.muted !== true) setVolume(original.current);
    }, [latest]);

    const setVolume = useCallback((volume: number) => {
        if (original.current !== null) remember(volume);
        latest.current.setVolume(Math.round(volume * factor.current));
    }, [latest, remember]);

    return { volume: chosen ?? actual, setVolume };
}
