import React, { useEffect, useState } from 'react';
import { REACTION } from './model';
import styles from './reactions.less';

export type Burst = { id: string; emoji: string; label: string };

// Delay plus fall must stay within REACTION.durationMs so every particle lands before removal.
const PARTICLES = {
    count: 36,
    minSizeRem: 1.6,
    maxSizeRem: 3.8,
    maxDelayMs: 900,
    minFallMs: 1800,
    maxFallMs: 2700,
    maxSwayVw: 8,
    maxSpinDeg: 300,
} as const;

const between = (min: number, max: number) => min + Math.random() * (max - min);

function createParticles() {
    return Array.from({ length: PARTICLES.count }, () => ({
        left: `${between(0, 100)}%`,
        fontSize: `${between(PARTICLES.minSizeRem, PARTICLES.maxSizeRem)}rem`,
        animationDelay: `${between(0, PARTICLES.maxDelayMs)}ms`,
        animationDuration: `${between(PARTICLES.minFallMs, PARTICLES.maxFallMs)}ms`,
        '--sway': `${between(-PARTICLES.maxSwayVw, PARTICLES.maxSwayVw)}vw`,
        '--spin': `${between(-PARTICLES.maxSpinDeg, PARTICLES.maxSpinDeg)}deg`,
    } as React.CSSProperties));
}

function BurstParticles({ burst, onDone }: { burst: Burst; onDone: (id: string) => void }) {
    const [particles] = useState(createParticles);
    useEffect(() => {
        const timer = window.setTimeout(() => onDone(burst.id), REACTION.durationMs);
        return () => window.clearTimeout(timer);
    }, [burst.id, onDone]);
    return (
        <>
            {particles.map((style, index) => (
                <span key={index} className={styles.particle} style={style} aria-hidden={true}>{burst.emoji}</span>
            ))}
        </>
    );
}

export default function ReactionBursts({ bursts, onDone }: { bursts: Burst[]; onDone: (id: string) => void }) {
    const toastStyle = { animationDuration: `${REACTION.durationMs}ms` };
    return (
        <div className={styles.overlay}>
            {bursts.map((burst) => <BurstParticles key={burst.id} burst={burst} onDone={onDone} />)}
            <div className={styles.toasts} role={'status'} aria-live={'polite'}>
                {bursts.map((burst) => (
                    <p key={burst.id} className={styles.toast} style={toastStyle}>
                        <span className={styles.toastEmoji} aria-hidden={true}>{burst.emoji}</span>
                        {burst.label}
                    </p>
                ))}
            </div>
        </div>
    );
}
