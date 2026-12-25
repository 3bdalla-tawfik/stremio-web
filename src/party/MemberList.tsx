import React from 'react';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from './MemberPhoto';
import {
    MEMBER, PERMISSION, cutDifference, formatLength, guestOnline, hostOnline,
    type Member, type Permission, type Room,
} from './model';
import type { SharedPhoto } from './photo';
import styles from './members.less';

type Props = {
    room: Room;
    uid: string;
    members: Record<string, Member>;
    photos: Record<string, SharedPhoto>;
    disabled: boolean;
    now: () => number;
    onOpenPhoto: (photo: string, name: string) => void;
    onPermission: (uid: string, permission: Permission, enabled: boolean) => void;
    onHandOver: (uid: string) => void;
    onKick: (uid: string) => void;
};

const CONTROLS = [
    { permission: PERMISSION.playPause, key: 'WATCH_PARTY_PERMISSION_PLAY_PAUSE', label: 'Play / Pause' },
    { permission: PERMISSION.seek, key: 'WATCH_PARTY_PERMISSION_SEEK', label: 'Seek' },
    { permission: PERMISSION.text, key: 'WATCH_PARTY_PERMISSION_TEXT', label: 'Text' },
] as const;

export const initialOf = (label: string) => label.trim().charAt(0).toUpperCase();

// Everyone in the party. The host also decides here what each guest may do.
export default function MemberList({ room, uid: ownUid, members, photos, disabled, now, onOpenPhoto, onPermission, onHandOver, onKick }: Props) {
    const { t } = useTranslation();
    const isHost = room.host === ownUid;
    const hostVideo = members[room.host]?.video;
    const people = Object.entries(members).filter(([, { status }]) => status === MEMBER.active)
        .sort(([left], [right]) => Number(right === room.host) - Number(left === room.host));

    return (
        <ul className={styles.members} aria-label={t('WATCH_PARTY_MEMBERS', { defaultValue: 'Party members' })}>
            {people.map(([uid, member], index) => {
                const leads = uid === room.host;
                const role = leads ? t('WATCH_PARTY_HOST', { defaultValue: 'Host' }) : t('WATCH_PARTY_GUEST', { defaultValue: 'Guest {{number}}', number: index });
                const name = member.name || role;
                const online = leads ? hostOnline(member, now(), room.hostSince) : guestOnline(member, now());
                const presence = online ? t('WATCH_PARTY_ONLINE', { defaultValue: 'Online' }) : t('WATCH_PARTY_OFFLINE', { defaultValue: 'Offline' });
                const difference = leads ? null : cutDifference(member.video, hostVideo, room.mediaRevision);
                const allowed = CONTROLS.filter(({ permission }) => member.permissions[permission])
                    .map(({ key, label }) => t(key, { defaultValue: label })).join(' · ');
                const managed = isHost && !leads;
                return (
                    <li key={uid}>
                        <div className={styles.person}>
                            <span className={`${styles.presence} ${online ? styles.online : ''}`} title={presence}>
                                <MemberAvatar photo={photos[uid]?.small} name={name} className={`${styles.avatar} ${leads ? styles.host : ''}`}
                                    fallback={initialOf(name)} onOpen={() => onOpenPhoto(photos[uid].large, member.name)} />
                            </span>
                            <span className={styles.name}>
                                {name}{uid === ownUid ? t('WATCH_PARTY_YOU', { defaultValue: ' (you)' }) : ''}
                                <small>
                                    {member.name ? `${role} · ${presence}` : presence}
                                    {!isHost && uid === ownUid && ` · ${allowed || t('WATCH_PARTY_NO_PERMISSIONS', { defaultValue: 'Watching only' })}`}
                                </small>
                            </span>
                            {managed && (
                                <>
                                    <button type={'button'} disabled={disabled || !online} onClick={() => onHandOver(uid)}
                                        aria-label={t('WATCH_PARTY_HAND_OVER_TO', { defaultValue: 'Make {{name}} the host', name })}>
                                        {t('WATCH_PARTY_HAND_OVER', { defaultValue: 'Make host' })}
                                    </button>
                                    <button type={'button'} className={styles.kick} disabled={disabled} onClick={() => onKick(uid)}
                                        aria-label={t('WATCH_PARTY_KICK_MEMBER', { defaultValue: 'Remove {{name}}', name })}>
                                        {t('WATCH_PARTY_KICK', { defaultValue: 'Kick' })}
                                    </button>
                                </>
                            )}
                        </div>
                        {difference !== null && (
                            <small className={styles.cut}>{difference > 0 ?
                                t('WATCH_PARTY_CUT_LONGER', { defaultValue: 'Different video: {{time}} longer than the host\'s', time: formatLength(difference) }) :
                                t('WATCH_PARTY_CUT_SHORTER', { defaultValue: 'Different video: {{time}} shorter than the host\'s', time: formatLength(difference) })}</small>
                        )}
                        {managed && (
                            <div className={styles.permissions} role={'group'} aria-label={t('WATCH_PARTY_MEMBER_PERMISSIONS', { defaultValue: 'Playback permissions' })}>
                                {CONTROLS.map(({ permission, key, label }) => {
                                    const enabled = member.permissions[permission] === true;
                                    return (
                                        <button key={permission} type={'button'} aria-pressed={enabled} disabled={disabled} onClick={() => onPermission(uid, permission, !enabled)}>
                                            {t(key, { defaultValue: label })}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
