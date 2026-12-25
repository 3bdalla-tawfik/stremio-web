import React from 'react';
import type { VoicePerson } from './model';
import { LOOK, type OverlaySettings } from './overlayModel';
import styles from './overlay.less';

const avatarAddress = (id: string, avatar: string) => `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=128`;

type Props = { people: VoicePerson[]; settings: Pick<OverlaySettings, 'look' | 'size' | 'opacity'> };

// People in the Discord call. A green ring marks whoever is talking.
export default function VoicePeople({ people, settings: { look, size, opacity } }: Props) {
    return (
        <ul className={`${styles.people} ${styles[look]}`} style={{ fontSize: `${size / 100}rem`, opacity: opacity / 100 }}>
            {people.map(({ id, name, avatar, speaking }) => (
                <li key={id} className={speaking ? styles.speaking : ''} aria-label={name}>
                    {look !== LOOK.compact && (
                        <span className={styles.avatar} aria-hidden={true}>
                            {Array.from(name)[0]?.toUpperCase()}
                            {avatar !== null && <img src={avatarAddress(id, avatar)} alt={''} draggable={false} />}
                        </span>
                    )}
                    {look !== LOOK.avatars && <span className={styles.name}>{name}</span>}
                </li>
            ))}
        </ul>
    );
}
