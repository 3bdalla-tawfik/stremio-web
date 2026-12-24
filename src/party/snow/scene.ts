import { drawScene, drawTag, type Tag } from './draw';
import {
    BALL, MOTION, SNOW, ballPosition, claimSlot, clamp, columnAt, depthAt, findSupport, isGone, isResting, plough, rootOf,
    findHit, knock, scoop, settle, stackAbove, toss, touching, type Ball, type Balls, type Columns, type Point,
} from './model';

const SEND = { heldMs: 200, driftMs: 300, keepAliveMs: 4000 } as const;
// Throws reach other people late. Recent ones play in full from the moment they arrive.
const REPLAY_MS = 1500;
const TAG = { size: 12, afterThrowMs: 1500 } as const;
const POINTER = {
    // Slack around the snow, in world units.
    ploughMargin: 5,
    // Leaves the seek bar itself free for seeking.
    seekGap: 2,
    grabRadius: 13,
    flickWindowMs: 100,
    flickSpeed: 0.7,
    throwMs: 380,
} as const;
const THROW = { edge: 40, minHeight: 90, scatter: 45 } as const;
const TOSS_SPREAD = 0.2;
const REMOTE_EASE_MS = 110;
const MAX_PIXEL_RATIO = 1.5;
// The track is this share of the seek bar's height.
const TRACK_SHARE = 0.16;

export type SnowLink = {
    saveBall: (slot: number, ball: Ball) => void;
    saveColumns: (columns: Columns) => void;
};
type SceneOptions = {
    canvas: HTMLCanvasElement;
    // The seek bar's track area, which snow lies on. The player can replace this element, so it is read each time.
    track: () => HTMLElement | null;
    // Other controls around the track keep the pointer to themselves.
    controls: () => HTMLElement | null;
    player: string;
    nameOf: (player: string) => string;
    now: () => number;
    link: SnowLink | null;
    // Keeps the player's controls visible while snow is held.
    onHold: () => void;
};
type Grip = { slot: number; offset: Point; samples: (Point & { at: number })[]; moved: boolean; sentAt: number };
// A toss from this device. Its thrower works out what it hits, and everyone else receives the result.
type Shot = { slot: number; at: number; checked: number; ignored: ReadonlySet<number> };

const isAirborne = (ball: Ball) => ball.motion !== MOTION.held && ball.motion !== MOTION.drop;
const round = (value: number) => Math.round(value * 10) / 10;

export function createSnowScene({ canvas, track, controls, player, nameOf, now, link, onHold }: SceneOptions) {
    const context = canvas.getContext('2d')!;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const balls: Balls = Array.from({ length: SNOW.slots }, () => null);
    // Where balls held by other people are drawn, eased between their updates.
    const eased = new Map<number, Point>();
    const unsentColumns = new Set<number>();
    let columns: Columns = {};
    // Drawn snow depths, eased so other people's pushes glide between updates.
    let shownDepths: number[] = [];
    let shots: Shot[] = [];
    let grip: Grip | null = null;
    let pointer: Point | null = null;
    let blocked = false;
    let interactive = false;
    let frame: number | null = null;
    let lastFrame = 0;
    let columnsSentAt = 0;
    let left = 0;
    let top = 0;
    let scale = 1;

    const measure = () => {
        const area = canvas.getBoundingClientRect();
        const bar = track()?.getBoundingClientRect();
        if (!bar?.width) return area;
        scale = bar.width / SNOW.width;
        left = bar.left - area.left;
        top = bar.top + bar.height * (0.5 - TRACK_SHARE / 2) - area.top;
        return area;
    };
    const toWorld = (event: PointerEvent): Point => {
        const area = measure();
        return { x: (event.clientX - area.left - left) / scale, y: (top - (event.clientY - area.top)) / scale };
    };
    const view = (time: number): Balls => balls.map((ball, slot) => {
        if (!ball || isGone(ball, time)) return null;
        const settled = settle(ball, time);
        const position = settled.motion === MOTION.held ? eased.get(slot) : undefined;
        return position ? { ...settled, ...position } : settled;
    });

    // The rules only accept a ball signed by whoever changed it, and a stack can hold balls other people made.
    const setBall = (slot: number, change: Ball) => {
        const ball = { ...change, by: player };
        balls[slot] = ball;
        link?.saveBall(slot, { ...ball, x: round(ball.x), y: round(ball.y), radius: round(ball.radius), targetX: round(ball.targetX), targetY: round(ball.targetY) });
    };
    const setColumns = (next: Columns) => {
        Object.keys(next).map(Number).forEach((index) => {
            if (next[index] !== columns[index]) unsentColumns.add(index);
        });
        columns = next;
    };
    const sendColumns = (time: number) => {
        if (unsentColumns.size === 0) return;
        link?.saveColumns(Object.fromEntries(Array.from(unsentColumns, (index) => [index, { depth: round(columns[index].depth), at: columns[index].at }])));
        unsentColumns.clear();
        columnsSentAt = time;
    };
    // A snowman walks relative to where its base landed. Restart it from where it stands before its stack changes.
    const restart = (slot: number, scene: Balls, time: number) => {
        const base = scene[slot];
        const position = ballPosition(scene, slot, time);
        // A held snowman follows its holder instead.
        if (base && position && base.motion !== MOTION.held) setBall(slot, { ...base, ...position, motion: MOTION.drop, on: null, at: time });
    };

    const targetAt = (point: Point, time: number): { slot: number } | { slot: null } | null => {
        const scene = view(time);
        for (let slot = scene.length - 1; slot >= 0; slot--) {
            const ball = scene[slot];
            const free = ball && ball.motion !== MOTION.held && ball.motion !== MOTION.thrown;
            const position = free ? ballPosition(scene, slot, time) : null;
            if (position && Math.hypot(point.x - position.x, point.y - position.y) <= Math.max(ball!.radius, POINTER.grabRadius)) return { slot };
        }
        const onDrift = point.x >= 0 && point.x <= SNOW.width && point.y > POINTER.seekGap &&
            point.y <= depthAt(columns, columnAt(point.x), time) + POINTER.seekGap;
        return onDrift ? { slot: null } : null;
    };

    const grab = (point: Point) => {
        const time = now();
        const target = targetAt(point, time);
        if (!target) return false;
        const scene = view(time);
        const held = { motion: MOTION.held, at: time, on: null, targetX: 0, targetY: 0 };
        let slot = target.slot;
        let position: Point;
        if (slot !== null) {
            position = ballPosition(scene, slot, time)!;
            const root = rootOf(scene, slot);
            if (root !== slot) restart(root, scene, time);
            setBall(slot, { ...scene[slot]!, ...position, ...held });
        } else {
            slot = claimSlot(balls, time);
            if (slot === null) return false;
            const x = clamp(point.x, BALL.minRadius, SNOW.width - BALL.minRadius);
            const rolled = scoop(columns, x, BALL.minRadius, time);
            setColumns(rolled.columns);
            position = { x, y: rolled.radius };
            setBall(slot, { ...position, ...held, by: player, radius: rolled.radius, seed: Math.floor(Math.random() * 1e6) });
        }
        grip = {
            slot, moved: false, sentAt: time,
            offset: { x: position.x - point.x, y: position.y - point.y },
            samples: [{ ...point, at: time }],
        };
        canvas.style.cursor = 'grabbing';
        onHold();
        return true;
    };

    const drag = (point: Point) => {
        const ball = grip && balls[grip.slot];
        if (!grip || !ball) return;
        const time = now();
        let { radius } = ball;
        const x = clamp(point.x + grip.offset.x, radius, SNOW.width - radius);
        let y = clamp(point.y + grip.offset.y, radius, Math.max(radius, top / scale - radius));
        // Rolling along the bar picks up snow.
        if (stackAbove(balls, grip.slot).length === 0 && y - radius <= depthAt(columns, columnAt(x), time) + POINTER.ploughMargin) {
            const rolled = scoop(columns, x, radius, time);
            setColumns(rolled.columns);
            radius = rolled.radius;
            y = Math.max(y, radius);
        }
        balls[grip.slot] = { ...ball, x, y, radius, at: time };
        grip.moved = true;
        grip.samples = [...grip.samples.filter((sample) => time - sample.at <= POINTER.flickWindowMs), { ...point, at: time }];
    };

    const throwStack = (slot: number, position: Point, velocity: Point, time: number) => {
        const scene = view(time);
        const ceiling = Math.max(THROW.minHeight, top / scale - THROW.edge);
        [slot, ...stackAbove(scene, slot)].forEach((entry, index) => {
            const start = ballPosition(scene, entry, time)!;
            // Balls thrown together land side by side.
            const side = index === 0 ? 0 : index % 2 === 0 ? THROW.scatter : -THROW.scatter;
            setBall(entry, {
                ...scene[entry]!, ...start, motion: MOTION.thrown, on: null, at: time,
                targetX: clamp(position.x + velocity.x * POINTER.throwMs + side, THROW.edge, SNOW.width - THROW.edge),
                targetY: clamp(position.y + velocity.y * POINTER.throwMs + Math.abs(side), THROW.minHeight, ceiling),
            });
        });
    };

    const tossStack = (slot: number, velocity: Point, time: number) => {
        const scene = view(time);
        const stack = [slot, ...stackAbove(scene, slot)];
        const ignored = new Set([...stack, ...stack.flatMap((entry) => Array.from(touching(scene, entry, time)))]);
        stack.forEach((entry, index) => {
            const start = { ...scene[entry]!, ...ballPosition(scene, entry, time)! };
            // Balls tossed together spread out along the bar.
            setBall(entry, toss(start, { x: velocity.x * (1 - index * TOSS_SPREAD), y: velocity.y }, time));
            shots.push({ slot: entry, at: time, checked: time, ignored });
        });
    };

    const checkShots = (time: number) => {
        shots = shots.filter((shot) => {
            const ball = balls[shot.slot];
            // Someone caught it, or it has come to rest.
            if (ball?.motion !== MOTION.tossed || ball.at !== shot.at || isResting(ball, shot.checked)) return false;
            const scene = view(time);
            const hit = findHit(scene, shot.slot, shot.checked, time, shot.ignored);
            shot.checked = time;
            if (!hit) return true;
            const root = rootOf(scene, hit.slot);
            const knocked = knock(scene, shot.slot, hit);
            if (root !== hit.slot) restart(root, scene, hit.at);
            knocked.forEach(([slot, change]) => setBall(slot, change));
            return false;
        });
    };

    const release = (canThrow: boolean) => {
        if (!grip) return;
        const { slot, samples } = grip;
        const ball = balls[slot];
        grip = null;
        canvas.style.cursor = '';
        if (!ball) return;
        const time = now();
        const recent = samples.filter((sample) => time - sample.at <= POINTER.flickWindowMs);
        const first = recent[0];
        const last = recent[recent.length - 1];
        const elapsed = first ? Math.max(16, time - first.at) : 1;
        const velocity = first ? { x: (last.x - first.x) / elapsed, y: (last.y - first.y) / elapsed } : { x: 0, y: 0 };
        const flicked = canThrow && Math.hypot(velocity.x, velocity.y) >= POINTER.flickSpeed;
        // Mostly sideways flicks fly along the bar. Upward ones hit the screen.
        if (flicked && Math.abs(velocity.x) >= Math.abs(velocity.y)) {
            tossStack(slot, velocity, time);
        } else if (flicked && velocity.y > 0) {
            throwStack(slot, ball, velocity, time);
        } else {
            const scene = view(time);
            const on = findSupport(scene, slot, ball, time);
            if (on !== null) restart(rootOf(scene, on), scene, time);
            setBall(slot, { ...ball, motion: MOTION.drop, on, at: time });
        }
        sendColumns(time);
    };

    const updateCursor = () => {
        if (grip) return;
        const target = interactive && !blocked && pointer ? targetAt(pointer, now()) : null;
        canvas.style.pointerEvents = target ? 'auto' : 'none';
        canvas.style.cursor = target ? 'grab' : '';
    };

    const onPointerMove = (event: PointerEvent) => {
        if (frame === null) return;
        const { target } = event;
        if (target !== canvas) blocked = target instanceof Node && controls()?.contains(target) === true && !track()?.contains(target);
        const previous = pointer;
        pointer = toWorld(event);
        if (grip) {
            drag(pointer);
        } else if (interactive && !blocked && previous && event.pointerType === 'mouse') {
            const time = now();
            const reach = depthAt(columns, columnAt(pointer.x), time) + POINTER.ploughMargin;
            if (pointer.y > -POINTER.ploughMargin && pointer.y < reach) setColumns(plough(columns, previous.x, pointer.x, time));
        }
    };
    const onPointerDown = (event: PointerEvent) => {
        if (event.button !== 0 || !interactive || !grab(toWorld(event))) return;
        canvas.setPointerCapture(event.pointerId);
    };
    // The player reads mouse presses as seek, play or speed gestures. Prevent the default here and not on
    // pointerdown, which would also suppress the mouseup that lets the player hide its controls again.
    const onMouseDown = (event: MouseEvent) => {
        event.stopPropagation();
        event.preventDefault();
    };
    const onPointerUp = () => release(true);
    const onPointerCancel = () => release(false);

    const send = (time: number) => {
        if (time - columnsSentAt >= SEND.driftMs) sendColumns(time);
        const ball = grip && balls[grip.slot];
        if (!grip || !ball || time - grip.sentAt < (grip.moved ? SEND.heldMs : SEND.keepAliveMs)) return;
        grip.moved = false;
        grip.sentAt = time;
        setBall(grip.slot, { ...ball, at: time });
    };

    const ease = (elapsed: number) => {
        const share = 1 - Math.exp(-elapsed / REMOTE_EASE_MS);
        balls.forEach((ball, slot) => {
            if (!ball || ball.motion !== MOTION.held || ball.by === player) {
                eased.delete(slot);
                return;
            }
            const from = eased.get(slot) ?? ball;
            eased.set(slot, { x: from.x + (ball.x - from.x) * share, y: from.y + (ball.y - from.y) * share });
        });
    };

    const easeDepths = (elapsed: number, time: number): Columns => {
        const share = 1 - Math.exp(-elapsed / REMOTE_EASE_MS);
        shownDepths = Array.from({ length: SNOW.columns }, (_, index) => {
            const depth = depthAt(columns, index, time);
            const shown = shownDepths[index] ?? depth;
            return shown + (depth - shown) * share;
        });
        return Object.fromEntries(shownDepths.map((depth, index) => [index, { depth, at: time }]));
    };

    // Names the ball each other person is moving or has just thrown.
    const tagsFor = (scene: Balls, time: number): Tag[] => {
        const latest = new Map<string, number>();
        scene.forEach((ball, slot) => {
            if (!ball || ball.by === player) return;
            // Knocked balls carry the thrower's name too, but the thrower did not touch them.
            const active = ball.motion === MOTION.held || (ball.motion !== MOTION.knocked && isAirborne(ball) && time - ball.at < TAG.afterThrowMs);
            const previous = latest.get(ball.by);
            if (active && (previous === undefined || ball.at > scene[previous]!.at)) latest.set(ball.by, slot);
        });
        return Array.from(latest, ([by, slot]) => ({ slot, name: nameOf(by) }));
    };

    const render = (timestamp: number) => {
        frame = window.requestAnimationFrame(render);
        const area = measure();
        const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
        const width = Math.round(area.width * ratio);
        const height = Math.round(area.height * ratio);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        const time = now();
        const elapsed = Math.min(100, timestamp - lastFrame);
        ease(elapsed);
        lastFrame = timestamp;
        checkShots(time);
        send(time);
        updateCursor();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, width, height);
        context.setTransform(scale * ratio, 0, 0, scale * ratio, left * ratio, top * ratio);
        const scene = view(time);
        drawScene(context, scene, easeDepths(elapsed, time), time, top / scale, reducedMotion.matches);
        tagsFor(scene, time).forEach((tag) => drawTag(context, scene, tag, time, TAG.size / scale));
    };

    const pause = () => {
        release(false);
        sendColumns(now());
        if (frame !== null) window.cancelAnimationFrame(frame);
        frame = null;
        shots = [];
        shownDepths = [];
        pointer = null;
        canvas.style.pointerEvents = 'none';
    };

    window.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);

    return {
        // Hidden snow stops drawing and reacting. The shared state keeps updating.
        setVisible(visible: boolean) {
            if (visible && frame === null) frame = window.requestAnimationFrame(render);
            if (!visible && frame !== null) pause();
        },
        setInteractive(enabled: boolean) {
            interactive = enabled;
            if (!enabled) release(false);
        },
        receiveBall(slot: number, ball: Ball | null) {
            if (grip?.slot === slot) {
                if (ball?.by === player) return;
                // Someone else took this ball first.
                grip = null;
                canvas.style.cursor = '';
            }
            const time = now();
            const replayed = ball !== null && ball.by !== player && isAirborne(ball) && time - ball.at < REPLAY_MS;
            balls[slot] = replayed ? { ...ball, at: Math.max(ball.at, time) } : ball;
        },
        receiveColumns(received: Columns) {
            const unsent = Object.fromEntries(Array.from(unsentColumns, (index) => [index, columns[index]]));
            columns = { ...received, ...unsent };
        },
        dispose() {
            pause();
            window.removeEventListener('pointermove', onPointerMove);
            canvas.removeEventListener('pointerdown', onPointerDown);
            canvas.removeEventListener('mousedown', onMouseDown);
            canvas.removeEventListener('pointerup', onPointerUp);
            canvas.removeEventListener('pointercancel', onPointerCancel);
        },
    };
}

export type SnowScene = ReturnType<typeof createSnowScene>;
