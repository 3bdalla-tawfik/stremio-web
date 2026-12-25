import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import classnames from 'classnames';
import { getRecentEmojis, rememberEmoji } from './localPartySettings';
import { useParty } from './PartyProvider';
import { REACTION, validReaction } from './model';
import usePopover, { keepFocus } from './usePopover';
import styles from './reactions.less';

type Props = { className: string; iconClassName: string };

export default function ReactionPicker({ className, iconClassName }: Props) {
    const { t } = useTranslation();
    const { connected, react } = useParty();
    const { container, open, setOpen } = usePopover();
    const [custom, setCustom] = useState('');
    const [recent, setRecent] = useState<string[]>([]);
    const customEmoji = custom.trim();
    const title = t('WATCH_PARTY_REACT', { defaultValue: 'React' });

    const toggle = () => {
        if (!open) setRecent(getRecentEmojis());
        setOpen(!open);
    };

    const send = (emoji: string) => {
        if (!react(emoji)) return false;
        const updated = rememberEmoji(emoji);
        // Emojis already shown keep their place until the picker reopens, so repeated clicks hit the same one.
        setRecent((shown) => shown.includes(emoji) ? shown : updated);
        return true;
    };

    const emojiButton = (emoji: string) => (
        <button key={emoji} type={'button'} className={styles.preset} disabled={!connected}
            aria-label={t('WATCH_PARTY_REACT_WITH', { defaultValue: 'React with {{emoji}}', emoji })}
            onMouseDown={keepFocus} onClick={() => send(emoji)}>
            {emoji}
        </button>
    );

    return (
        <div ref={container} className={styles.picker}>
            <button type={'button'} className={classnames(className, styles.trigger, { disabled: !connected })}
                title={title} aria-label={title} aria-expanded={open} onMouseDown={keepFocus} onClick={toggle}>
                <svg className={iconClassName} viewBox={'0 0 24 24'} fill={'none'} stroke={'currentColor'} strokeWidth={1.8}
                    strokeLinecap={'round'} strokeLinejoin={'round'} aria-hidden={true}>
                    <circle cx={12} cy={12} r={9} />
                    <path d={'M8.5 14.5a4.5 4.5 0 0 0 7 0'} />
                    <path d={'M9 9.5h.01M15 9.5h.01'} strokeWidth={2.6} />
                </svg>
            </button>
            {open && (
                <div className={styles.popover} role={'group'} aria-label={title}>
                    {recent.length > 0 && (
                        <div className={styles.recent} role={'group'} aria-label={t('WATCH_PARTY_RECENT_EMOJIS', { defaultValue: 'Recently used' })}>
                            {recent.map(emojiButton)}
                        </div>
                    )}
                    <div className={styles.presets}>{REACTION.presets.map(emojiButton)}</div>
                    <form className={styles.custom} onSubmit={(event) => {
                        event.preventDefault();
                        if (send(customEmoji)) setCustom('');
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
