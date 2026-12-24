// Shared snow. Positions use world units: the seek bar is SNOW.width wide and y grows upward from it,
// so every screen size shows the same scene. Motion is a function of the party clock, so only
// deliberate actions are sent to the party.

export const SNOW = {
    collection: 'snow',
    driftId: 'drift',
    ballPrefix: 'ball-',
    // Ball documents are reused slots, so a room never stores more than this. Firestore rules repeat the limit.
    slots: 16,
    width: 1000,
    columns: 50,
    naturalDepth: 14,
    regrowMsPerUnit: 8000,
    maxDepth: 70,
    maxSlope: 16,
} as const;

export const BALL = {
    minRadius: 10,
    maxRadius: 36,
    growth: 1.6,
    gravity: 0.0022,
    minFallMs: 120,
    bounce: 5,
    bounceMs: 420,
    maxStack: 3,
    // Stacked balls sink into each other a little.
    stackSpacing: 0.86,
    // A holder that stops reporting has disconnected, so the ball drops.
    heldTimeoutMs: 12000,
    flightMs: 480,
    flightArc: 40,
    splatMs: 8000,
    splatFadeMs: 2500,
} as const;

// Thrown balls hit the screen. Tossed balls fly along the bar, and knocked ones were hit by a tossed ball.
export const MOTION = { held: 'held', drop: 'drop', thrown: 'thrown', tossed: 'tossed', knocked: 'knocked' } as const;

// Speeds are world units per millisecond.
export const TOSS = {
    maxSpeed: 1.8,
    minLift: 0.35,
    maxLift: 1,
    rollMs: 500,
    // Slower balls only touch what they reach.
    minHitSpeed: 0.12,
    hitStepMs: 8,
} as const;
const KNOCK = { share: 0.6, minSpeed: 0.15, maxSpeed: 0.8, spread: 0.25, lift: 0.4, liftStep: 0.15, rebound: 0.15 } as const;

const WALK = { reach: 70, periodMs: 36000, margin: 40 } as const;
const MOVE = { idle: 'idle', hop: 'hop', wave: 'wave', dance: 'dance' } as const;
const MOVES = [MOVE.wave, MOVE.idle, MOVE.hop, MOVE.dance, MOVE.wave, MOVE.idle] as const;
const MOVE_MS = 4000;
const BLINK = { everyMs: 3700, forMs: 140 } as const;
const COLUMN_WIDTH = SNOW.width / SNOW.columns;
// Snow left behind in each column the cursor pushes through.
const PLOUGH_RESIDUE = 2.5;
const SCOOP_SHARE = 0.75;

export type Point = { x: number; y: number };
export type Column = { depth: number; at: number };
export type Columns = Record<number, Column>;
export type Ball = Point & {
    motion: typeof MOTION[keyof typeof MOTION];
    radius: number;
    // Where a thrown ball hits the screen. For a tossed or knocked ball, x is where it would stop
    // if the bar had no ends, and y is the top of its arc.
    targetX: number;
    targetY: number;
    // The slot this ball is stacked on.
    on: number | null;
    by: string;
    at: number;
    seed: number;
};
export type Balls = (Ball | null)[];
export type Pose = { x: number; hop: number; tilt: number; wave: number; facing: 1 | -1; blink: boolean };

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const mix = (from: number, to: number, progress: number) => from + (to - from) * progress;

// Integer hash, so every client derives the same "random" values.
export function noise(seed: number, step = 0) {
    let hash = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(step, 0xc2b2ae35);
    hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
    hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
    return ((hash ^ (hash >>> 15)) >>> 0) / 2 ** 32;
}

export const columnAt = (x: number) => clamp(Math.floor(x / COLUMN_WIDTH), 0, SNOW.columns - 1);

// Untouched columns hold settled snow. Cleared ones fill up again over time.
export function depthAt(columns: Columns, index: number, now: number) {
    const natural = SNOW.naturalDepth * (0.55 + 0.6 * noise(index));
    const column = columns[index];
    if (!column) return natural;
    if (column.depth >= natural) return column.depth;
    return Math.min(natural, column.depth + Math.max(0, now - column.at) / SNOW.regrowMsPerUnit);
}

function changeDepths(columns: Columns, changes: Map<number, number>, now: number): Columns {
    const next = { ...columns };
    changes.forEach((depth, index) => { next[index] = { depth, at: now }; });
    return next;
}

// Push snow from one position to another. Snow piles up ahead of the cursor and slides off steep sides.
export function plough(columns: Columns, fromX: number, toX: number, now: number): Columns {
    const start = columnAt(fromX);
    const end = columnAt(toX);
    if (start === end) return columns;
    const step = end > start ? 1 : -1;
    const changes = new Map<number, number>();
    const depth = (index: number) => changes.get(index) ?? depthAt(columns, index, now);
    const move = (from: number, to: number, amount: number) => {
        if (to < 0 || to >= SNOW.columns) return;
        const moved = Math.min(amount, SNOW.maxDepth - depth(to));
        if (moved <= 0) return;
        changes.set(from, depth(from) - moved);
        changes.set(to, depth(to) + moved);
    };
    for (let index = start; index !== end; index += step) move(index, index + step, depth(index) - PLOUGH_RESIDUE);
    for (let index = end; index >= 0 && index < SNOW.columns; index += step) {
        const next = index + step;
        if (next < 0 || next >= SNOW.columns) break;
        const excess = depth(index) - depth(next) - SNOW.maxSlope;
        if (excess <= 0) break;
        move(index, next, excess / 2);
    }
    return changeDepths(columns, changes, now);
}

// Take snow from under a ball. Returns the remaining snow and the grown radius.
export function scoop(columns: Columns, x: number, radius: number, now: number) {
    if (radius >= BALL.maxRadius) return { columns, radius };
    const changes = new Map<number, number>();
    let area = 0;
    for (let index = columnAt(x - radius / 2); index <= columnAt(x + radius / 2); index++) {
        const depth = depthAt(columns, index, now);
        // Snow this thin is left alone, so a resting ball does not keep rewriting its column.
        if (depth < 1) continue;
        const taken = depth * SCOOP_SHARE;
        changes.set(index, depth - taken);
        area += taken * COLUMN_WIDTH;
    }
    if (area === 0) return { columns, radius };
    return {
        columns: changeDepths(columns, changes, now),
        radius: Math.min(BALL.maxRadius, Math.sqrt(radius ** 2 + area * BALL.growth / Math.PI)),
    };
}

export function isGone(ball: Ball | null, now: number) {
    return ball === null || (ball.motion === MOTION.thrown && now - ball.at > BALL.flightMs + BALL.splatMs);
}

// A ball whose holder disappeared falls where it was last seen.
export function settle(ball: Ball, now: number): Ball {
    if (ball.motion !== MOTION.held || now - ball.at <= BALL.heldTimeoutMs) return ball;
    return { ...ball, motion: MOTION.drop, at: ball.at + BALL.heldTimeoutMs };
}

const isTossed = (ball: Ball) => ball.motion === MOTION.tossed || ball.motion === MOTION.knocked;

function flightMs(ball: Ball) {
    const apex = Math.max(ball.y, ball.targetY, ball.radius);
    return Math.sqrt(2 * (apex - ball.y) / BALL.gravity) + Math.sqrt(2 * (apex - ball.radius) / BALL.gravity);
}

export const isResting = (ball: Ball, now: number) => ball.motion === MOTION.drop ||
    (isTossed(ball) && now - ball.at >= flightMs(ball) + TOSS.rollMs);

// Launch a ball along the bar from where it is.
export function toss(ball: Ball, velocity: Point, now: number): Ball {
    const lift = clamp(velocity.y, TOSS.minLift, TOSS.maxLift);
    const tossed = { ...ball, motion: MOTION.tossed, on: null, at: now, targetY: ball.y + lift ** 2 / (2 * BALL.gravity) };
    const travel = clamp(velocity.x, -TOSS.maxSpeed, TOSS.maxSpeed) * (flightMs(tossed) + TOSS.rollMs / 2);
    return { ...tossed, targetX: clamp(ball.x + travel, -SNOW.width, 2 * SNOW.width) };
}

// Both ends of the bar act as walls, so a position past an end is folded back.
function foldIntoBar(x: number, radius: number) {
    const span = SNOW.width - 2 * radius;
    const offset = (((x - radius) % (2 * span)) + 2 * span) % (2 * span);
    return radius + (offset > span ? 2 * span - offset : offset);
}

// A tossed ball flies in an arc at a constant speed, then rolls to a stop.
function tossPosition(ball: Ball, now: number): Point {
    const elapsed = Math.max(0, now - ball.at);
    const flight = flightMs(ball);
    const speed = (ball.targetX - ball.x) / (flight + TOSS.rollMs / 2);
    const rolled = clamp(elapsed - flight, 0, TOSS.rollMs);
    const x = ball.x + speed * (Math.min(elapsed, flight) + rolled - rolled ** 2 / (2 * TOSS.rollMs));
    const lift = Math.sqrt(2 * BALL.gravity * Math.max(0, ball.targetY - ball.y));
    const y = elapsed >= flight ? ball.radius : Math.max(ball.radius, ball.y + lift * elapsed - BALL.gravity * elapsed ** 2 / 2);
    return { x: foldIntoBar(x, ball.radius), y };
}

function supportOf(balls: Balls, slot: number) {
    const on = balls[slot]?.on ?? null;
    const support = on === null ? null : balls[on];
    return on !== null && on !== slot && support && (support.motion === MOTION.drop || support.motion === MOTION.held) ? on : null;
}

export function rootOf(balls: Balls, slot: number) {
    let root = slot;
    for (let height = 1; height < BALL.maxStack; height++) {
        const support = supportOf(balls, root);
        if (support === null) break;
        root = support;
    }
    return root;
}

export function stackAbove(balls: Balls, slot: number) {
    const above: number[] = [];
    let current = slot;
    while (above.length < BALL.maxStack - 1) {
        const next = balls.findIndex((ball, index) => ball !== null && ball.motion === MOTION.drop && supportOf(balls, index) === current);
        if (next === -1 || next === slot || above.includes(next)) break;
        above.push(next);
        current = next;
    }
    return above;
}

// Two or more stacked balls are a snowman. It strolls along the bar and does a new move every few seconds.
export function snowmanPose(base: Ball, now: number): Pose {
    const elapsed = Math.max(0, now - base.at);
    const reach = Math.max(0, Math.min(WALK.reach, base.x - WALK.margin, SNOW.width - WALK.margin - base.x));
    const phase = elapsed / WALK.periodMs * Math.PI * 2;
    const progress = elapsed % MOVE_MS / MOVE_MS;
    const strength = Math.sin(progress * Math.PI);
    const move = MOVES[Math.floor(noise(base.seed, Math.floor(elapsed / MOVE_MS)) * MOVES.length)];
    const beat = Math.sin(progress * Math.PI * 6);
    return {
        x: Math.sin(phase) * reach,
        hop: move === MOVE.hop ? Math.abs(Math.sin(progress * Math.PI * 4)) * 16 : move === MOVE.dance ? Math.abs(beat) * 5 : 0,
        tilt: move === MOVE.dance ? beat * strength * 0.14 : Math.sin(elapsed / 900) * 0.025,
        wave: move === MOVE.wave ? strength : 0,
        facing: Math.cos(phase) >= 0 ? 1 : -1,
        blink: elapsed % BLINK.everyMs > BLINK.everyMs - BLINK.forMs,
    };
}

function fall(ball: Ball, target: Point, now: number): Point {
    const elapsed = Math.max(0, now - ball.at);
    const height = Math.max(0, ball.y - target.y);
    const duration = Math.max(BALL.minFallMs, Math.sqrt(2 * height / BALL.gravity));
    const progress = Math.min(1, elapsed / duration);
    const bounceProgress = clamp((elapsed - duration) / BALL.bounceMs, 0, 1);
    const bounce = Math.min(BALL.bounce, height * 0.1) * Math.sin(bounceProgress * Math.PI) * (1 - bounceProgress);
    return { x: mix(ball.x, target.x, progress), y: mix(ball.y, target.y, progress ** 2) + bounce };
}

export function ballPosition(balls: Balls, slot: number, now: number, depth = 0): Point | null {
    const ball = balls[slot];
    if (!ball) return null;
    if (ball.motion === MOTION.held) return { x: ball.x, y: ball.y };
    if (isTossed(ball)) return tossPosition(ball, now);
    if (ball.motion === MOTION.thrown) {
        const progress = clamp((now - ball.at) / BALL.flightMs, 0, 1);
        return {
            x: mix(ball.x, ball.targetX, progress),
            y: mix(ball.y, ball.targetY, progress) + Math.sin(progress * Math.PI) * BALL.flightArc,
        };
    }
    const on = depth < BALL.maxStack - 1 ? supportOf(balls, slot) : null;
    const support = on === null ? null : ballPosition(balls, on, now, depth + 1);
    if (on !== null && support) {
        return fall(ball, { x: support.x, y: support.y + (balls[on]!.radius + ball.radius) * BALL.stackSpacing }, now);
    }
    const ground = fall(ball, { x: ball.x, y: ball.radius }, now);
    if (stackAbove(balls, slot).length === 0) return ground;
    const pose = snowmanPose(ball, now);
    return { x: ground.x + pose.x, y: ground.y + pose.hop };
}

// The highest free ball below a released one, if their combined stack still fits.
export function findSupport(balls: Balls, slot: number, position: Point, now: number) {
    const carried = 1 + stackAbove(balls, slot).length;
    let best: { slot: number; y: number } | null = null;
    balls.forEach((ball, index) => {
        if (index === slot || !ball || !isResting(ball, now) || rootOf(balls, index) === slot) return;
        const root = rootOf(balls, index);
        if (balls[root]?.motion === MOTION.held || stackAbove(balls, index).length > 0) return;
        if (1 + stackAbove(balls, root).length + carried > BALL.maxStack) return;
        const top = ballPosition(balls, index, now);
        if (!top || Math.abs(top.x - position.x) > ball.radius || position.y <= top.y) return;
        if (!best || top.y > best.y) best = { slot: index, y: top.y };
    });
    return (best as { slot: number } | null)?.slot ?? null;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Every ball in a stack that this ball already touches. A toss must not hit what it was launched from.
export function touching(balls: Balls, slot: number, now: number) {
    const position = ballPosition(balls, slot, now);
    const roots = new Set(balls.flatMap((ball, index) => {
        const other = ballPosition(balls, index, now);
        return position && ball && other && distance(position, other) <= ball.radius + balls[slot]!.radius ? [rootOf(balls, index)] : [];
    }));
    return new Set(balls.flatMap((ball, index) => ball && roots.has(rootOf(balls, index)) ? [index] : []));
}

export type Hit = { slot: number; at: number; velocityX: number };

// The first resting ball that a tossed ball runs into between two moments.
export function findHit(balls: Balls, slot: number, from: number, to: number, ignored: ReadonlySet<number>): Hit | null {
    const ball = balls[slot];
    if (!ball || !isTossed(ball)) return null;
    for (let at = from; at <= to; at += TOSS.hitStepMs) {
        const position = ballPosition(balls, slot, at)!;
        const velocityX = (position.x - ballPosition(balls, slot, at - TOSS.hitStepMs)!.x) / TOSS.hitStepMs;
        if (Math.abs(velocityX) < TOSS.minHitSpeed) continue;
        const hit = balls.findIndex((other, index) => index !== slot && !ignored.has(index) && other !== null && isResting(other, at) &&
            balls[rootOf(balls, index)]!.motion !== MOTION.held && distance(position, ballPosition(balls, index, at)!) <= ball.radius + other.radius);
        if (hit !== -1) return { slot: hit, at, velocityX };
    }
    return null;
}

// The struck ball and everything on it fly off, and the tossed ball bounces back a little.
export function knock(balls: Balls, slot: number, hit: Hit): [number, Ball][] {
    const direction = Math.sign(hit.velocityX);
    const speed = clamp(Math.abs(hit.velocityX) * KNOCK.share, KNOCK.minSpeed, KNOCK.maxSpeed);
    const launch = (index: number, velocity: Point): [number, Ball] =>
        [index, { ...toss({ ...balls[index]!, ...ballPosition(balls, index, hit.at)! }, velocity, hit.at), motion: MOTION.knocked }];
    const struck = [hit.slot, ...stackAbove(balls, hit.slot)].map((index, height) =>
        launch(index, { x: direction * speed * (1 + KNOCK.spread * height), y: KNOCK.lift + KNOCK.liftStep * height }));
    return [...struck, launch(slot, { x: -direction * KNOCK.rebound, y: 0 })];
}

// A random free slot makes two people starting balls at once unlikely to collide. A full scene recycles its oldest loose ball.
export function claimSlot(balls: Balls, now: number, random = Math.random()) {
    const indexes = Array.from({ length: SNOW.slots }, (_, index) => index);
    const free = indexes.filter((index) => isGone(balls[index], now));
    if (free.length > 0) return free[Math.floor(random * free.length)];
    const loose = indexes.filter((index) => isResting(balls[index]!, now) &&
        supportOf(balls, index) === null && stackAbove(balls, index).length === 0);
    if (loose.length === 0) return null;
    return loose.reduce((oldest, index) => balls[index]!.at < balls[oldest]!.at ? index : oldest);
}

const finite = (...values: unknown[]) => values.every((value) => Number.isFinite(value));

// Rules check types. The ranges are checked here because every client draws whatever the room holds.
export function readBall(data: Record<string, unknown>): Ball | null {
    const { motion, x, y, radius, targetX, targetY, on, by, at, seed } = data as Ball;
    if (!Object.values(MOTION).includes(motion) || !finite(x, y, radius, targetX, targetY, at, seed) || typeof by !== 'string') return null;
    return {
        motion, at, seed, by,
        x: clamp(x, 0, SNOW.width), y: Math.max(0, y),
        radius: clamp(radius, BALL.minRadius, BALL.maxRadius),
        targetX: clamp(targetX, -SNOW.width, 2 * SNOW.width), targetY: Math.max(0, targetY),
        on: Number.isInteger(on) && on! >= 0 && on! < SNOW.slots ? on : null,
    };
}

export function readColumns(data: Record<string, unknown>): Columns {
    return Object.fromEntries(Object.entries(data).flatMap(([key, value]) => {
        const { depth, at } = (value ?? {}) as Column;
        const index = Number(key);
        if (!Number.isInteger(index) || index < 0 || index >= SNOW.columns || !finite(depth, at)) return [];
        return [[index, { depth: clamp(depth, 0, SNOW.maxDepth), at }]];
    }));
}
