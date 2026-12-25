import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParty } from '../PartyProvider';
import { TIMING, isFresh, pieceDelays, splitText, textDirection, textSize, validScreenText, type Piece, type ScreenText } from './model';
import styles from './text.less';

function pieceStyle({ style, seconds }: ScreenText, { offset, order }: Piece) {
    const { inMs, outMs } = TIMING[style];
    const { inDelay, outDelay } = pieceDelays(style, seconds, order);
    // Each piece runs two animations: In, then Out.
    return {
        '--offset': offset,
        animationDuration: `${inMs}ms, ${outMs}ms`,
        animationDelay: `${inDelay}ms, ${outDelay}ms`,
    } as React.CSSProperties;
}

function Scene({ screenText }: { screenText: ScreenText }) {
    const { text, sender, style, seconds } = screenText;
    const words = useMemo(() => splitText(text), [text]);
    const sceneStyle = { '--duration': `${seconds * 1000}ms`, '--size': textSize(text) } as React.CSSProperties;
    return (
        <div className={`${styles.scene} ${styles[style]}`} style={sceneStyle}>
            <div className={styles.block} aria-hidden={true}>
                <p className={styles.text} dir={textDirection(text)}>
                    {words.map((pieces, word) => (
                        <React.Fragment key={word}>
                            {word > 0 && ' '}
                            <span className={styles.word} dir={'auto'}>
                                {pieces.map((piece, index) => (
                                    <span key={index} className={`${styles.piece} ${piece.emoji ? styles.emoji : ''}`} style={pieceStyle(screenText, piece)}>
                                        {piece.value}
                                    </span>
                                ))}
                            </span>
                        </React.Fragment>
                    ))}
                </p>
                {sender && <p className={styles.sender} dir={'auto'}>{sender}</p>}
            </div>
        </div>
    );
}

// Shows a text sent from a player or with /text on Discord over the movie, then removes it.
export default function CinematicText() {
    const { room, now } = useParty();
    const latest = room?.screenText;
    const seenAt = useRef<number | null>(null);
    const [shown, setShown] = useState<ScreenText | null>(null);

    useEffect(() => {
        if (!latest || seenAt.current === latest.at) return;
        seenAt.current = latest.at;
        if (validScreenText(latest) && isFresh(latest, now())) setShown(latest);
    }, [latest, now]);

    useEffect(() => {
        if (shown === null) return;
        const timer = window.setTimeout(() => setShown(null), shown.seconds * 1000);
        return () => window.clearTimeout(timer);
    }, [shown]);

    return (
        <div className={styles.overlay}>
            <p className={styles.spoken} role={'status'}>{shown && (shown.sender ? `${shown.sender}: ${shown.text}` : shown.text)}</p>
            {shown !== null && <Scene key={shown.at} screenText={shown} />}
        </div>
    );
}
