import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import classnames from 'classnames';
import { useParty } from './PartyProvider';
import { REACTION, validReaction } from './model';
import styles from './reactions.less';

type Props = { className: string; iconClassName: string };

// Mouse clicks leave focus where it was, so Space keeps reaching the player's play / pause.
const keepFocus = (event: React.MouseEvent) => event.preventDefault();
const ESCAPE = 'Escape';

export default function ReactionPicker({ className, iconClassName }: Props) {
    const { t } = useTranslation();
    const { connected, react } = useParty();
    const [open, setOpen] = useState(false);
    const [custom, setCustom] = useState('');
    const container = useRef<HTMLDivElement>(null);
    const customEmoji = custom.trim();
    const title = t('WATCH_PARTY_REACT', { defaultValue: 'React' });

    useEffect(() => {
        if (!open) return;
        const closeOutside = (event: MouseEvent) => {
            if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
        };
        // Capture Escape first so it closes the picker without also leaving fullscreen or the player.
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== ESCAPE) return;
            event.stopPropagation();
            setOpen(false);
        };
        window.addEventListener('mousedown', closeOutside);
        window.addEventListener('keydown', closeOnEscape, true);
        return () => {
            window.removeEventListener('mousedown', closeOutside);
            window.removeEventListener('keydown', closeOnEscape, true);
        };
    }, [open]);

    return (
        <div ref={container} className={styles.picker}>
            <button type={'button'} className={classnames(className, styles.trigger, { disabled: !connected })}
                title={title} aria-label={title} aria-expanded={open} onMouseDown={keepFocus} onClick={() => setOpen((current) => !current)}>
                <svg className={iconClassName} viewBox={'0 0 24 24'} fill={'none'} stroke={'currentColor'} strokeWidth={1.8}
                    strokeLinecap={'round'} strokeLinejoin={'round'} aria-hidden={true}>
                    <circle cx={12} cy={12} r={9} />
                    <path d={'M8.5 14.5a4.5 4.5 0 0 0 7 0'} />
                    <path d={'M9 9.5h.01M15 9.5h.01'} strokeWidth={2.6} />
                </svg>
            </button>
            {open && (
                <div className={styles.popover} role={'group'} aria-label={title}>
                    <div className={styles.presets}>
                        {REACTION.presets.map((emoji) => (
                            <button key={emoji} type={'button'} className={styles.preset} disabled={!connected}
                                aria-label={t('WATCH_PARTY_REACT_WITH', { defaultValue: 'React with {{emoji}}', emoji })}
                                onMouseDown={keepFocus} onClick={() => react(emoji)}>
                                {emoji}
                            </button>
                        ))}
                    </div>
                    <form className={styles.custom} onSubmit={(event) => {
                        event.preventDefault();
                        if (react(customEmoji)) setCustom('');
                    }}>
                        <input value={custom} autoComplete={'off'} spellCheck={false}
                            placeholder={t('WATCH_PARTY_ANY_EMOJI', { defaultValue: 'Any emoji' })}
                            title={t('WATCH_PARTY_ANY_EMOJI_HINT', { defaultValue: 'Type or paste one emoji. On Windows, press Win + . to open the emoji panel.' })}
                            aria-invalid={customEmoji !== '' && !validReaction(customEmoji)}
                            onChange={(event) => setCustom(event.target.value)} />
                        <button type={'submit'} disabled={!connected || !validReaction(customEmoji)}>
                            {t('WATCH_PARTY_SEND_REACTION', { defaultValue: 'Send' })}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}
