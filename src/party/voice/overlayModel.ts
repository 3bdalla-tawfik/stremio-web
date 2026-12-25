import type { VoicePerson } from './model';

export const LOOK = { avatars: 'avatars', names: 'names', compact: 'compact' } as const;
export type Look = typeof LOOK[keyof typeof LOOK];

export const OVERLAY = {
    storage: 'watch-party.overlay',
    looks: Object.values(LOOK) as readonly Look[],
    // Percentages.
    size: { min: 60, max: 220, step: 10 },
    opacity: { min: 20, max: 100, step: 5 },
    // Seconds without talk. 0 never hides.
    hideChoices: [0, 2, 5, 10],
} as const;

export type OverlaySettings = {
    enabled: boolean;
    // Share of the free space to the left of and above the overlay, from 0 to 1.
    x: number;
    y: number;
    size: number;
    opacity: number;
    look: Look;
    // Shows the whole call instead of only the people talking.
    everyone: boolean;
    hideAfterSeconds: number;
};

export const DEFAULT_OVERLAY: OverlaySettings = {
    enabled: true, x: 0, y: 0, size: 100, opacity: 90, look: LOOK.names, everyone: false, hideAfterSeconds: 2,
};

export const POSITIONS = {
    topLeft: { x: 0, y: 0 }, top: { x: 0.5, y: 0 }, topRight: { x: 1, y: 0 },
    left: { x: 0, y: 0.5 }, right: { x: 1, y: 0.5 },
    bottomLeft: { x: 0, y: 1 }, bottom: { x: 0.5, y: 1 }, bottomRight: { x: 1, y: 1 },
} as const;
export type Position = keyof typeof POSITIONS;

export type Place = Pick<OverlaySettings, 'x' | 'y'>;

const SNAP = { points: [0, 0.5, 1], distance: 0.04 } as const;
const snap = (value: number) => SNAP.points.find((point) => Math.abs(point - value) <= SNAP.distance) ?? value;

// Pulls a dragged overlay onto an edge or the middle when it is close.
export const snapPlace = ({ x, y }: Place): Place => ({ x: snap(x), y: snap(y) });

// Null after dragging the overlay to a place of its own.
export const positionOf = ({ x, y }: Place) =>
    (Object.keys(POSITIONS) as Position[]).find((name) => POSITIONS[name].x === x && POSITIONS[name].y === y) ?? null;

const within = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

export function parseOverlaySettings(value: unknown): OverlaySettings {
    const stored = (typeof value === 'object' && value !== null ? value : {}) as Partial<OverlaySettings>;
    const { size, opacity, hideChoices, looks } = OVERLAY;
    return {
        enabled: typeof stored.enabled === 'boolean' ? stored.enabled : DEFAULT_OVERLAY.enabled,
        x: within(stored.x, 0, 1, DEFAULT_OVERLAY.x),
        y: within(stored.y, 0, 1, DEFAULT_OVERLAY.y),
        size: within(stored.size, size.min, size.max, DEFAULT_OVERLAY.size),
        opacity: within(stored.opacity, opacity.min, opacity.max, DEFAULT_OVERLAY.opacity),
        look: looks.find((look) => look === stored.look) ?? DEFAULT_OVERLAY.look,
        everyone: typeof stored.everyone === 'boolean' ? stored.everyone : DEFAULT_OVERLAY.everyone,
        hideAfterSeconds: hideChoices.find((seconds) => seconds === stored.hideAfterSeconds) ?? DEFAULT_OVERLAY.hideAfterSeconds,
    };
}

// Records when each person in the call last spoke, and forgets those who left.
export const trackSpeakers = (spokeAt: ReadonlyMap<string, number>, people: VoicePerson[], now: number) =>
    new Map(people.flatMap(({ id, speaking }) => {
        const at = speaking ? now : spokeAt.get(id);
        return at === undefined ? [] : [[id, at] as const];
    }));

// A hidden overlay is an empty list.
export function visiblePeople(
    people: VoicePerson[],
    spokeAt: ReadonlyMap<string, number>,
    { everyone, hideAfterSeconds }: Pick<OverlaySettings, 'everyone' | 'hideAfterSeconds'>,
    now: number,
) {
    const recent = people.filter(({ id }) => {
        const at = spokeAt.get(id);
        return at !== undefined && (hideAfterSeconds === 0 || now - at < hideAfterSeconds * 1000);
    });
    if (!everyone) return recent;
    return hideAfterSeconds === 0 || recent.length > 0 ? people : [];
}
