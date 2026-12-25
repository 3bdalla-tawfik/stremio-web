import { useRef, useState } from 'react';
import { snapPlace, type Place } from './overlayModel';

const share = (offset: number, free: number) => free <= 0 ? 0 : Math.max(0, Math.min(1, offset / free));

// Drags a box inside an area. The place is the share of free space to the left of and above the box.
export default function useOverlayDrag(place: Place, onDrop: (place: Place) => void) {
    const [dragged, setDragged] = useState<Place | null>(null);
    const area = useRef<HTMLDivElement>(null);
    const box = useRef<HTMLDivElement>(null);
    const grip = useRef<{ x: number; y: number } | null>(null);
    const { x, y } = dragged ?? place;

    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0 || !box.current) return;
        const { left, top } = box.current.getBoundingClientRect();
        grip.current = { x: event.clientX - left, y: event.clientY - top };
        box.current.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        if (!grip.current || !box.current || !area.current) return;
        const around = area.current.getBoundingClientRect();
        const own = box.current.getBoundingClientRect();
        setDragged(snapPlace({
            x: share(event.clientX - grip.current.x - around.left, around.width - own.width),
            y: share(event.clientY - grip.current.y - around.top, around.height - own.height),
        }));
    };
    const onRelease = () => {
        grip.current = null;
        if (dragged) onDrop(dragged);
        setDragged(null);
    };

    return {
        area,
        box,
        dragging: dragged !== null,
        place: { x, y },
        boxProps: {
            style: { left: `${x * 100}%`, top: `${y * 100}%`, transform: `translate(${-x * 100}%, ${-y * 100}%)` },
            onPointerDown,
            onPointerMove,
            onPointerUp: onRelease,
            onPointerCancel: onRelease,
        },
    };
}
