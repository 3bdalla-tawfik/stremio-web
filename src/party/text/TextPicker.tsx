import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import classnames from 'classnames';
import { useParty } from '../PartyProvider';
import usePopover, { keepFocus } from '../usePopover';
import popoverStyles from '../reactions.less';
import { TEXT, TEXT_STYLE, cleanScreenText, screenBusy, type TextStyle } from './model';
import styles from './textPicker.less';

type Props = { className: string; iconClassName: string };

const STYLE_TEXT: Record<TextStyle, readonly [string, string]> = {
    [TEXT_STYLE.title]: ['WATCH_PARTY_TEXT_TITLE', 'Title'],
    [TEXT_STYLE.epic]: ['WATCH_PARTY_TEXT_EPIC', 'Epic'],
    [TEXT_STYLE.neon]: ['WATCH_PARTY_TEXT_NEON', 'Neon'],
    [TEXT_STYLE.glitch]: ['WATCH_PARTY_TEXT_GLITCH', 'Glitch'],
    [TEXT_STYLE.typewriter]: ['WATCH_PARTY_TEXT_TYPEWRITER', 'Typewriter'],
    [TEXT_STYLE.crawl]: ['WATCH_PARTY_TEXT_CRAWL', 'Crawl'],
};
const STYLES = Object.values(TEXT_STYLE);

// Button and popover that show a text over the movie for everyone. The host allows it per guest.
export default function TextPicker({ className, iconClassName }: Props) {
    const { t } = useTranslation();
    const { connected, isHost, permissions, room, now, showText } = useParty();
    const { container, open, setOpen } = usePopover();
    const [text, setText] = useState('');
    const [style, setStyle] = useState<TextStyle>(TEXT_STYLE.title);
    const [seconds, setSeconds] = useState<number>(TEXT.defaultSeconds);
    const [sending, setSending] = useState(false);
    const [problem, setProblem] = useState('');
    const title = t('WATCH_PARTY_TEXT', { defaultValue: 'Show a text on screen' });

    if (!isHost && permissions.text !== true) return null;

    const send = async (event: React.FormEvent) => {
        event.preventDefault();
        if (screenBusy(room?.screenText, now())) {
            setProblem(t('WATCH_PARTY_TEXT_BUSY', { defaultValue: 'Another text is still on the screen.' }));
            return;
        }
        setProblem('');
        setSending(true);
        const shown = await showText({ text: cleanScreenText(text), style, seconds });
        setSending(false);
        if (shown) {
            setText('');
            // Nothing should cover the text.
            setOpen(false);
        } else {
            setProblem(t('WATCH_PARTY_TEXT_ERROR', { defaultValue: 'Could not show the text. Try again.' }));
        }
    };

    return (
        <div ref={container} className={popoverStyles.picker}>
            <button type={'button'} className={classnames(className, popoverStyles.trigger, { disabled: !connected })}
                title={title} aria-label={title} aria-expanded={open} onMouseDown={keepFocus} onClick={() => { setProblem(''); setOpen(!open); }}>
                <svg className={iconClassName} viewBox={'0 0 24 24'} fill={'none'} stroke={'currentColor'} strokeWidth={1.8}
                    strokeLinecap={'round'} strokeLinejoin={'round'} aria-hidden={true}>
                    <path d={'M5 8V5h14v3M12 5v14M9 19h6'} />
                </svg>
            </button>
            {open && (
                <form className={`${popoverStyles.popover} ${styles.form}`} aria-label={title} onSubmit={(event) => void send(event)}>
                    <div className={styles.row}>
                        <input autoFocus={true} value={text} maxLength={TEXT.maxLength * 2} autoComplete={'off'} dir={'auto'}
                            aria-label={t('WATCH_PARTY_TEXT_MESSAGE', { defaultValue: 'Text' })}
                            placeholder={t('WATCH_PARTY_TEXT_PLACEHOLDER', { defaultValue: 'Say something cinematic' })}
                            onChange={(event) => setText(event.target.value)} />
                        <button type={'submit'} className={styles.send} disabled={!connected || sending || cleanScreenText(text) === ''}>
                            {t('WATCH_PARTY_TEXT_SHOW', { defaultValue: 'Show' })}
                        </button>
                    </div>
                    <div className={styles.styles} role={'group'} aria-label={t('WATCH_PARTY_TEXT_STYLE', { defaultValue: 'Style' })}>
                        {STYLES.map((name) => (
                            <button key={name} type={'button'} className={`${styles.style} ${styles[name]}`} aria-pressed={name === style} onClick={() => setStyle(name)}>
                                {t(STYLE_TEXT[name][0], { defaultValue: STYLE_TEXT[name][1] })}
                            </button>
                        ))}
                    </div>
                    <div className={styles.row}>
                        <div className={styles.seconds} role={'group'} aria-label={t('WATCH_PARTY_TEXT_SECONDS', { defaultValue: 'How long it stays' })}>
                            {TEXT.secondChoices.map((choice) => (
                                <button key={choice} type={'button'} aria-pressed={choice === seconds} onClick={() => setSeconds(choice)}>
                                    {t('WATCH_PARTY_BUFFER_SECONDS', { defaultValue: '{{seconds}} s', seconds: choice })}
                                </button>
                            ))}
                        </div>
                        {problem && <small role={'alert'}>{problem}</small>}
                    </div>
                </form>
            )}
        </div>
    );
}
