import React, { useEffect, useRef, useState } from 'react';
import useLiveRef from 'stremio/common/useLiveRef';
import { isWinter } from './model';
import { createSnowScene, type SnowScene } from './scene';
import styles from './snow.less';

type Props = {
    trackRef: React.RefObject<HTMLElement>;
    controlsRef: React.RefObject<HTMLElement>;
    visible: boolean;
    interactive: boolean;
    onHold: () => void;
};

function Snow({ trackRef, controlsRef, visible, interactive, onHold }: Props) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const scene = useRef<SnowScene | null>(null);
    const hold = useLiveRef(onHold);

    useEffect(() => {
        if (!canvas.current) return;
        const created = createSnowScene({
            canvas: canvas.current,
            track: () => trackRef.current,
            controls: () => controlsRef.current,
            onHold: () => hold.current(),
        });
        scene.current = created;
        return () => {
            created.dispose();
            scene.current = null;
        };
    }, [trackRef, controlsRef, hold]);

    useEffect(() => { scene.current?.setVisible(visible); }, [visible]);
    useEffect(() => { scene.current?.setInteractive(interactive); }, [interactive]);

    return <canvas ref={canvas} className={`${styles.snow} ${visible ? '' : styles.hidden}`} aria-hidden={true} />;
}

// Snow on the seek bar in winter. It stays on this device, also in a party.
export default function SnowLayer(props: Props) {
    const [winter] = useState(() => isWinter(new Date()));
    return winter ? <Snow {...props} /> : null;
}
