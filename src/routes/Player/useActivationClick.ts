// Copyright (C) 2017-2026 Smart code 203358507

import { useCallback, useLayoutEffect, useRef } from 'react';

// Focus arrives right before the press that activated the window.
const ACTIVATION_MS = 200;

// Recognizes a click that only brought the window back to the front, so it does not also play or pause.
const useActivationClick = () => {
    const activated = useRef(false);

    useLayoutEffect(() => {
        let focusedAt = -Infinity;
        const onFocus = () => { focusedAt = performance.now(); };
        const onMouseDown = () => {
            activated.current = !document.hasFocus() || performance.now() - focusedAt < ACTIVATION_MS;
        };
        window.addEventListener('focus', onFocus);
        window.addEventListener('mousedown', onMouseDown, true);
        return () => {
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('mousedown', onMouseDown, true);
        };
    }, []);

    return useCallback(() => activated.current, []);
};

export default useActivationClick;
