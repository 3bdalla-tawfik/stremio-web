import {
    BALL, MOTION, SNOW, ballPosition, clamp, depthAt, isGone, noise, snowmanPose, stackAbove,
    type Ball, type Balls, type Columns, type Point, type Pose,
} from './model';

const FLAKES = { count: 80, height: 300, minFallMs: 7000, maxFallMs: 14000, sway: 14, minSize: 0.9, maxSize: 2.4 } as const;
const COLOR = {
    snow: '#ffffff', shade: '#c3d8f3', dent: 'rgba(150, 180, 215, 0.45)', outline: 'rgba(90, 120, 160, 0.35)',
    coal: '#23232b', carrot: '#f58a2e', stick: '#6b4a32', scarf: '#d3324a', scarfDark: '#a82238', hat: '#d3324a',
} as const;
const TAU = Math.PI * 2;
const SPLAT_LOBES = 11;
const PUFF = { ms: 450, bits: 10, reach: 45, size: 5 } as const;
const TAG_STYLE = { background: 'rgba(12, 10, 24, 0.8)', text: '#ffffff', font: 'PlusJakartaSans, sans-serif', maxLength: 18 } as const;

export type Tag = { slot: number; name: string };

type Context = CanvasRenderingContext2D;

function circle(context: Context, x: number, y: number, radius: number, color: string) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, TAU);
    context.fill();
}

// Each flake repeats on its own period, and the repeat number picks a new column.
function drawFlakes(context: Context, now: number) {
    for (let index = 0; index < FLAKES.count; index++) {
        const period = FLAKES.minFallMs + noise(index, 1) * (FLAKES.maxFallMs - FLAKES.minFallMs);
        const time = now / period + noise(index, 2);
        const cycle = Math.floor(time);
        const progress = time - cycle;
        const x = noise(index, cycle) * SNOW.width + Math.sin(progress * 9 + index) * FLAKES.sway;
        context.globalAlpha = 0.85 * Math.min(1, progress * 5);
        circle(context, x, -FLAKES.height * (1 - progress), FLAKES.minSize + noise(index, 3) * (FLAKES.maxSize - FLAKES.minSize), COLOR.snow);
    }
    context.globalAlpha = 1;
}

function drawDrift(context: Context, columns: Columns, now: number) {
    const width = SNOW.width / SNOW.columns;
    const depths = Array.from({ length: SNOW.columns }, (_, index) => depthAt(columns, index, now));
    const gradient = context.createLinearGradient(0, -Math.max(...depths), 0, 0);
    gradient.addColorStop(0, COLOR.snow);
    gradient.addColorStop(1, COLOR.shade);
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(0, 0);
    depths.forEach((depth, index) => {
        const x = (index + 0.5) * width;
        const next = depths[index + 1] ?? 0;
        context.quadraticCurveTo(x, -depth, x + width / 2, -(depth + next) / 2);
    });
    context.lineTo(SNOW.width, 0);
    context.closePath();
    context.fill();
}

function drawBall(context: Context, { x, y }: Point, radius: number, seed: number) {
    const gradient = context.createRadialGradient(x - radius * 0.35, -y - radius * 0.4, radius * 0.1, x, -y, radius);
    gradient.addColorStop(0, COLOR.snow);
    gradient.addColorStop(0.6, '#f1f7ff');
    gradient.addColorStop(1, COLOR.shade);
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(x, -y, radius, 0, TAU);
    context.fill();
    context.strokeStyle = COLOR.outline;
    context.lineWidth = 0.6;
    context.stroke();
    // The dents turn with x, so a pushed ball looks like it rolls.
    for (let index = 0; index < 4; index++) {
        const angle = noise(seed, index) * TAU + x / radius;
        const distance = radius * (0.3 + 0.4 * noise(seed, index + 10));
        circle(context, x + Math.cos(angle) * distance, -y + Math.sin(angle) * distance, radius * 0.08, COLOR.dent);
    }
}

function drawArm(context: Context, { x, y }: Point, radius: number, side: 1 | -1, lift: number) {
    const angle = 0.35 + lift;
    const handX = x + side * radius * (0.85 + Math.cos(angle) * 0.95);
    const handY = -y - radius * (0.2 + Math.sin(angle) * 0.95);
    context.strokeStyle = COLOR.stick;
    context.lineCap = 'round';
    context.lineWidth = radius * 0.1;
    context.beginPath();
    context.moveTo(x + side * radius * 0.85, -y - radius * 0.2);
    context.lineTo(handX, handY);
    [-0.5, 0.5].forEach((spread) => {
        context.moveTo(handX, handY);
        context.lineTo(handX + side * Math.cos(angle + spread) * radius * 0.28, handY - Math.sin(angle + spread) * radius * 0.28);
    });
    context.stroke();
}

function drawHat(context: Context, { x, y }: Point, radius: number, facing: number) {
    const brim = -y - radius * 0.62;
    const tip = { x: x - facing * radius * 0.95, y: brim - radius * 0.75 };
    context.fillStyle = COLOR.hat;
    context.beginPath();
    context.moveTo(x - radius * 0.72, brim);
    context.quadraticCurveTo(x - radius * 0.1 * facing, brim - radius * 1.5, tip.x, tip.y);
    context.quadraticCurveTo(x + radius * 0.35 * facing, brim - radius * 0.8, x + radius * 0.72, brim);
    context.closePath();
    context.fill();
    context.strokeStyle = COLOR.snow;
    context.lineCap = 'round';
    context.lineWidth = radius * 0.28;
    context.beginPath();
    context.moveTo(x - radius * 0.7, brim);
    context.lineTo(x + radius * 0.7, brim);
    context.stroke();
    circle(context, tip.x, tip.y, radius * 0.2, COLOR.snow);
}

function drawFace(context: Context, { x, y }: Point, radius: number, { facing, blink }: Pose) {
    const centre = x + facing * radius * 0.2;
    [-1, 1].forEach((side) => {
        context.fillStyle = COLOR.coal;
        context.beginPath();
        context.ellipse(centre + side * radius * 0.28, -y - radius * 0.18, radius * 0.09, radius * (blink ? 0.02 : 0.12), 0, 0, TAU);
        context.fill();
    });
    context.fillStyle = COLOR.carrot;
    context.beginPath();
    context.moveTo(centre, -y - radius * 0.08);
    context.lineTo(centre + facing * radius * 0.75, -y + radius * 0.08);
    context.lineTo(centre, -y + radius * 0.14);
    context.closePath();
    context.fill();
    for (let index = -2; index <= 2; index++) {
        circle(context, centre + index * radius * 0.15, -y + radius * (0.48 - Math.abs(index) * 0.06), radius * 0.05, COLOR.coal);
    }
}

function drawScarf(context: Context, neck: Point, radius: number, facing: number) {
    context.strokeStyle = COLOR.scarf;
    context.lineCap = 'round';
    context.lineWidth = radius * 0.3;
    context.beginPath();
    context.moveTo(neck.x - radius * 0.65, -neck.y);
    context.quadraticCurveTo(neck.x, -neck.y + radius * 0.25, neck.x + radius * 0.65, -neck.y);
    context.stroke();
    context.strokeStyle = COLOR.scarfDark;
    context.beginPath();
    context.moveTo(neck.x - facing * radius * 0.45, -neck.y + radius * 0.1);
    context.lineTo(neck.x - facing * radius * 0.55, -neck.y + radius * 0.75);
    context.stroke();
}

function drawStack(context: Context, balls: Balls, slots: number[], now: number, still: boolean) {
    const parts = slots.map((slot) => ({ ball: balls[slot]!, position: ballPosition(balls, slot, now)! }));
    const [base] = parts;
    if (parts.length === 1) {
        drawBall(context, base.position, base.ball.radius, base.ball.seed);
        return;
    }
    const pose = snowmanPose(base.ball, now);
    const body = parts[parts.length - 2];
    const head = parts[parts.length - 1];
    const lift = pose.wave * (0.9 + Math.sin(now / 90) * 0.35);
    const footY = base.position.y - base.ball.radius;
    context.save();
    // Lean around the feet.
    context.translate(base.position.x, -footY);
    context.rotate(still || base.ball.motion === MOTION.held ? 0 : pose.tilt);
    context.translate(-base.position.x, footY);
    drawArm(context, body.position, body.ball.radius, -1, 0);
    drawArm(context, body.position, body.ball.radius, 1, lift);
    parts.forEach(({ ball, position }) => drawBall(context, position, ball.radius, ball.seed));
    [-0.1, 0.25, 0.6].forEach((offset) => {
        circle(context, body.position.x + pose.facing * body.ball.radius * 0.15, -body.position.y + body.ball.radius * offset, body.ball.radius * 0.07, COLOR.coal);
    });
    drawScarf(context, { x: head.position.x, y: head.position.y - head.ball.radius * 0.8 }, head.ball.radius, pose.facing);
    drawFace(context, head.position, head.ball.radius, pose);
    drawHat(context, head.position, head.ball.radius, pose.facing);
    context.restore();
}

function drawSplat(context: Context, ball: Ball, landed: number, ceiling: number) {
    const x = ball.targetX;
    // Screens differ in height, so keep every hit on screen.
    const y = Math.min(ball.targetY, ceiling - ball.radius);
    const slide = landed / BALL.splatMs * ball.radius * 1.2;
    const spread = ball.radius * (0.7 + 0.5 * Math.min(1, landed / 90));
    context.globalAlpha = clamp((BALL.splatMs - landed) / BALL.splatFadeMs, 0, 1) * 0.95;
    circle(context, x, -y + slide, spread, '#f4f9ff');
    for (let index = 0; index < SPLAT_LOBES; index++) {
        const angle = (index + noise(ball.seed, index) * 0.7) / SPLAT_LOBES * TAU;
        const distance = spread * (0.85 + noise(ball.seed, index + 20) * 0.75);
        const drip = Math.max(0, Math.sin(angle)) * slide;
        circle(context, x + Math.cos(angle) * distance, -y + slide + Math.sin(angle) * distance + drip, spread * (0.16 + noise(ball.seed, index + 40) * 0.22), COLOR.snow);
    }
    context.globalAlpha = 1;
}

// Loose snow bursts from the spot where a ball was hit.
function drawPuff(context: Context, ball: Ball, now: number) {
    const progress = (now - ball.at) / PUFF.ms;
    if (progress < 0 || progress >= 1) return;
    context.globalAlpha = 1 - progress;
    for (let index = 0; index < PUFF.bits; index++) {
        const angle = (index + noise(ball.seed, index)) / PUFF.bits * TAU;
        const reach = ball.radius * 0.6 + PUFF.reach * (0.4 + 0.6 * noise(ball.seed, index + 60)) * Math.sqrt(progress);
        circle(context, ball.x + Math.cos(angle) * reach, -ball.y + Math.sin(angle) * reach, PUFF.size * (1 - progress * 0.6), COLOR.snow);
    }
    context.globalAlpha = 1;
}

// A person's name above the ball they are moving. Size is the text height in world units.
export function drawTag(context: Context, balls: Balls, { slot, name }: Tag, now: number, size: number) {
    const position = ballPosition(balls, slot, now);
    if (!position) return;
    const characters = Array.from(name);
    const text = characters.length > TAG_STYLE.maxLength ? `${characters.slice(0, TAG_STYLE.maxLength).join('')}…` : name;
    context.font = `600 ${size}px ${TAG_STYLE.font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const width = context.measureText(text).width + size;
    const height = size * 1.6;
    const x = clamp(position.x, width / 2, SNOW.width - width / 2);
    const y = -position.y - balls[slot]!.radius * 1.9 - height / 2;
    context.fillStyle = TAG_STYLE.background;
    context.beginPath();
    context.roundRect(x - width / 2, y - height / 2, width, height, height / 2);
    context.fill();
    context.fillStyle = TAG_STYLE.text;
    context.fillText(text, x, y);
}

// The context is already moved to the left end of the seek bar and scaled to world units.
export function drawScene(context: Context, balls: Balls, columns: Columns, now: number, ceiling: number, still: boolean) {
    if (!still) drawFlakes(context, now);
    const live = balls.map((ball) => isGone(ball, now) ? null : ball);
    const drawn = new Set<number>();
    const roots = live.flatMap((ball, slot) => ball && ball.motion !== MOTION.thrown && (ball.on === null || ball.motion === MOTION.held) ? [slot] : []);
    const drawFrom = (slot: number) => {
        const slots = [slot, ...stackAbove(live, slot)].filter((entry) => !drawn.has(entry));
        slots.forEach((entry) => drawn.add(entry));
        drawStack(context, live, slots, now, still);
    };
    roots.forEach(drawFrom);
    live.forEach((ball, slot) => {
        if (!ball || drawn.has(slot)) return;
        if (ball.motion !== MOTION.thrown) {
            // Its support disappeared, so it stands alone.
            drawFrom(slot);
        } else if (now - ball.at < BALL.flightMs) {
            drawBall(context, ballPosition(live, slot, now)!, ball.radius, ball.seed);
        } else {
            drawSplat(context, ball, now - ball.at - BALL.flightMs, ceiling);
        }
    });
    live.forEach((ball) => { if (ball?.motion === MOTION.knocked) drawPuff(context, ball, now); });
    drawDrift(context, columns, now);
}
