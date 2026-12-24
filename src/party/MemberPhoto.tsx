import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '@stremio/stremio-icons/react';
import { PHOTO } from './photo';
import styles from './photos.less';

type AvatarProps = { photo: string | undefined; name: string; className: string; fallback: string; onOpen: () => void };

export function MemberAvatar({ photo, name, className, fallback, onOpen }: AvatarProps) {
    const { t } = useTranslation();
    if (!photo) return <span className={className} aria-hidden={true}>{fallback}</span>;
    const label = t('WATCH_PARTY_VIEW_PHOTO', { defaultValue: 'View photo of {{name}}', name });
    return (
        <button className={`${className} ${styles.photoAvatar}`} type={'button'} title={label} aria-label={label} onClick={onOpen}>
            <img src={photo} alt={''} />
        </button>
    );
}

type ControlsProps = { hasPhoto: boolean; disabled: boolean; onPick: (file: File) => void; onRemove: () => void };

export function PhotoControls({ hasPhoto, disabled, onPick, onRemove }: ControlsProps) {
    const { t } = useTranslation();
    const input = useRef<HTMLInputElement>(null);
    return (
        <div className={styles.controls}>
            <input ref={input} type={'file'} accept={PHOTO.accept} hidden={true} onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                // Lets the same file be picked again.
                event.currentTarget.value = '';
                if (file) onPick(file);
            }} />
            <button type={'button'} disabled={disabled} onClick={() => input.current?.click()}>
                {hasPhoto ? t('WATCH_PARTY_CHANGE_PHOTO', { defaultValue: 'Change photo' }) : t('WATCH_PARTY_ADD_PHOTO', { defaultValue: 'Add photo' })}
            </button>
            {hasPhoto && (
                <button type={'button'} disabled={disabled} onClick={onRemove}>
                    {t('WATCH_PARTY_REMOVE_PHOTO', { defaultValue: 'Remove photo' })}
                </button>
            )}
        </div>
    );
}

export function PhotoViewer({ photo, name, onClose }: { photo: string; name: string; onClose: () => void }) {
    const { t } = useTranslation();
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    return (
        <dialog className={styles.viewer} ref={dialog} aria-label={name} onClose={onClose} onClick={() => dialog.current?.close()}>
            <img src={photo} alt={name} />
            <p>{name}</p>
            <button type={'button'} title={t('BUTTON_CLOSE')} aria-label={t('BUTTON_CLOSE')}>
                <Icon className={styles.closeIcon} name={'close'} />
            </button>
        </dialog>
    );
}
