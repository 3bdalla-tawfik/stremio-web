import React, { useEffect, useState } from 'react';
import { useParty } from '../PartyProvider';
import type { VoicePerson } from './model';
import { trackSpeakers, visiblePeople } from './overlayModel';
import useOverlayDrag from './useOverlayDrag';
import VoicePeople from './VoicePeople';
import { followVoice } from './voiceFeed';
import styles from './overlay.less';

// Shows over the movie who is talking on Discord. It can be dragged while the player's controls are visible.
export default function VoiceOverlay({ movable }: { movable: boolean }) {
    const { overlay: settings, changeOverlay } = useParty();
    const { enabled, everyone, hideAfterSeconds } = settings;
    const [people, setPeople] = useState<VoicePerson[]>([]);
    const { area, box, boxProps } = useOverlayDrag(settings, changeOverlay);

    useEffect(() => {
        if (!enabled) return;
        let spokeAt: ReadonlyMap<string, number> = new Map();
        let shown = '';
        const stop = followVoice((status) => {
            const now = performance.now();
            const call = status?.people ?? [];
            spokeAt = trackSpeakers(spokeAt, call, now);
            const visible = visiblePeople(call, spokeAt, { everyone, hideAfterSeconds }, now);
            const next = JSON.stringify(visible);
            // Polling is frequent, so only changes are rendered.
            if (next !== shown) setPeople(visible);
            shown = next;
        });
        return () => {
            stop();
            setPeople([]);
        };
    }, [enabled, everyone, hideAfterSeconds]);

    if (people.length === 0) return null;
    return (
        <div ref={area} className={styles.area}>
            {/* The player reads mouse presses as playback gestures. */}
            <div ref={box} className={`${styles.box} ${movable ? styles.movable : ''}`} {...boxProps} onMouseDown={(event) => event.stopPropagation()}>
                <VoicePeople people={people} settings={settings} />
            </div>
        </div>
    );
}
