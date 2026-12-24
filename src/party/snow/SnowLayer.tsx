import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import useLiveRef from 'stremio/common/useLiveRef';
import { getRoomClient, logPartyFailure } from '../firebaseRoom';
import { useParty } from '../PartyProvider';
import { createSnowScene, type SnowLink, type SnowScene } from './scene';
import styles from './snow.less';

type Props = {
    trackRef: React.RefObject<HTMLElement>;
    controlsRef: React.RefObject<HTMLElement>;
    visible: boolean;
    interactive: boolean;
    onHold: () => void;
};

const SOLO_PLAYER = 'solo';

// Snow on the seek bar. In a party everyone shares one scene; alone it stays on this device.
export default function SnowLayer({ trackRef, controlsRef, visible, interactive, onHold }: Props) {
    const { t } = useTranslation();
    const { code, uid, members, connected, now } = useParty();
    const nameOf = useLiveRef((player: string) => members[player]?.name || t('WATCH_PARTY_SOMEONE', { defaultValue: 'Someone' }));
    const canvas = useRef<HTMLCanvasElement>(null);
    const scene = useRef<SnowScene | null>(null);
    const hold = useLiveRef(onHold);
    const shared = code !== null && uid !== null;
    // Changes made while disconnected would never match the party again.
    const enabled = interactive && (!shared || connected);

    useEffect(() => {
        if (!canvas.current) return;
        let link: SnowLink | null = null;
        // Without a subscription there is no shared scene, so the snow carries on locally.
        let subscribed = true;
        if (shared) {
            const client = getRoomClient();
            const attempt = (save: () => Promise<void>) => {
                if (!subscribed) return;
                // Snow is decoration, so a failure never interrupts the party.
                // Firestore restores the shared state after a rejected write, and the subscription delivers it.
                save().catch((failure) => logPartyFailure('snow update', failure));
            };
            link = {
                saveBall: (slot, ball) => attempt(() => client.saveSnowball(code, slot, ball)),
                saveColumns: (columns) => attempt(() => client.saveSnowColumns(code, columns)),
            };
        }
        const created = createSnowScene({
            canvas: canvas.current,
            track: () => trackRef.current,
            controls: () => controlsRef.current,
            player: uid ?? SOLO_PLAYER,
            nameOf: (player) => nameOf.current(player),
            now: shared ? now : Date.now,
            link,
            onHold: () => hold.current(),
        });
        scene.current = created;
        const unsubscribe = shared ? getRoomClient().watchSnow(code, created.receiveBall, created.receiveColumns,
            (failure) => {
                subscribed = false;
                logPartyFailure('snow subscription', failure);
            }) : undefined;
        return () => {
            created.dispose();
            unsubscribe?.();
            scene.current = null;
        };
    }, [code, uid, shared, now, trackRef, controlsRef, hold, nameOf]);

    useEffect(() => { scene.current?.setVisible(visible); }, [visible, code, uid]);
    useEffect(() => { scene.current?.setInteractive(enabled); }, [enabled, code, uid]);

    return <canvas ref={canvas} className={`${styles.snow} ${visible ? '' : styles.hidden}`} aria-hidden={true} />;
}
