import { useEffect, useRef, useState } from 'react';

const ESCAPE = 'Escape';

// Mouse clicks leave focus where it was, so Space keeps reaching the player's play / pause.
export const keepFocus = (event: React.MouseEvent) => event.preventDefault();

// A popover next to its button. A click outside or Escape closes it.
export default function usePopover() {
    const [open, setOpen] = useState(false);
    const container = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const closeOutside = (event: MouseEvent) => {
            if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
        };
        // Capture Escape first so it closes the popover without also leaving fullscreen or the player.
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

    return { container, open, setOpen };
}
