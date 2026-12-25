import React, { useEffect, useRef, useState } from 'react';

const DURATION_MS = 1200;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// Runs up to a number, from zero at first and from the last number after that.
export default function CountUp({ value }: { value: number }) {
    const [shown, setShown] = useState(0);
    const from = useRef(0);

    useEffect(() => {
        if (window.matchMedia(REDUCED_MOTION).matches) {
            setShown(value);
            return;
        }
        const start = performance.now();
        const origin = from.current;
        let frame = 0;
        const step = (now: number) => {
            const progress = Math.min(1, Math.max(0, now - start) / DURATION_MS);
            from.current = Math.round(origin + (value - origin) * (1 - Math.pow(1 - progress, 4)));
            setShown(from.current);
            if (progress < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frame);
    }, [value]);

    return <>{shown.toLocaleString()}</>;
}
