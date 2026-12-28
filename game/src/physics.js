// Aurora Ice — stone physics and curling rules, pure and testable.
// A stone: { id, team, x, y, vx, vy, spin, angle, moving, out, touched }
// spin is -1..1: positive curls toward +y (an out-turn for a right-hander
// delivering up-sheet), negative toward -y. Curl grows as the stone slows,
// which is why a draw bends late and a take-out barely bends at all.

import { SHEET, PHYSICS } from './config.js';

let nextStoneId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextStoneId++, team, x, y, vx: 0, vy: 0,
    spin: 0, angle: Math.random() * Math.PI * 2,
    moving: false, out: false, touched: false, delivered: false,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export function stoneSpeed(s) {
  return Math.hypot(s.vx, s.vy);
}

export function distToButton(s) {
  return Math.hypot(s.x - SHEET.teeX, s.y);
}

export function inHouse(s) {
  return !s.out && distToButton(s) <= SHEET.ringRadii[0] + SHEET.stoneR;
}

export function inFreeGuardZone(s) {
  return !s.out && s.x > SHEET.farHogX && s.x < SHEET.teeX && !inHouse(s)
    && Math.abs(s.y) < SHEET.halfWidth;
}

export function isGuard(s) {
  return inFreeGuardZone(s) && Math.abs(s.y) < SHEET.ringRadii[0];
}

// Advance every moving stone by dt seconds. sweep is 0..1 (how hard the
// brushes are working on the delivered stone right now). Returns events:
// { type:'hit', a, b, strength } and { type:'rest', stone }.
export function stepStones(stones, dt, sweep = 0, deliveredId = -1) {
  const events = [];
  const sub = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / sub;
  for (let i = 0; i < sub; i++) {
    for (const s of stones) {
      if (s.out || !s.moving) continue;
      const speed = stoneSpeed(s);
      if (speed <= PHYSICS.stopSpeed) { restStone(s, events); continue; }
      const swept = s.id === deliveredId ? sweep : 0;
      const friction = PHYSICS.friction * (1 - PHYSICS.sweepFrictionCut * swept);
      // Curl: sideways acceleration, stronger as the stone slows down.
      const curlScale = Math.min(1.7, Math.max(0.35, 2.6 / speed));
      const curl = s.spin * PHYSICS.curlAccel * curlScale
        * (1 - PHYSICS.sweepCurlCut * swept);
      const px = -s.vy / speed, py = s.vx / speed; // left of travel
      s.vx += px * curl * h;
      s.vy += py * curl * h;
      // Friction opposes travel; a swept stone keeps its line and its legs.
      const slowed = Math.max(0, speed - friction * h);
      const keep = slowed / speed;
      s.vx *= keep; s.vy *= keep;
      s.x += s.vx * h;
      s.y += s.vy * h;
      s.angle += s.spin * h * (0.6 + speed * 0.25);
      if (slowed <= PHYSICS.stopSpeed) restStone(s, events);
    }
    resolveCollisions(stones, events);
  }
  return events;
}

function restStone(s, events) {
  if (!s.moving) return;
  s.moving = false; s.vx = 0; s.vy = 0;
  events.push({ type: 'rest', stone: s });
}

export function resolveCollisions(stones, events = []) {
  const minDist = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.out) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.out) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      // Separate overlapping stones, splitting the correction.
      const push = (minDist - d) / 2 + 0.0005;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      // Equal masses: exchange the normal component of velocity, damped.
      const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rvn < 0) {
        const impulse = -(1 + PHYSICS.restitution) / 2 * rvn;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // A glancing hit passes a little rotation across.
        const tangent = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
        b.spin = clamp(b.spin + tangent * 0.05 + a.spin * 0.25, -1.2, 1.2);
        a.spin *= 0.55;
        a.touched = true; b.touched = true;
        if (stoneSpeed(a) > PHYSICS.stopSpeed) a.moving = true;
        if (stoneSpeed(b) > PHYSICS.stopSpeed) b.moving = true;
        events.push({ type: 'hit', a, b, strength: Math.min(1, -rvn / 5) });
      }
    }
  }
  return events;
}

// Stones that leave the sheet, cross the back line, or stop short of the
// far hog line without touching anything are removed from play.
export function applyOutOfPlay(stones, delivered) {
  const removed = [];
  for (const s of stones) {
    if (s.out || s.moving) continue;
    const beyondBack = s.x - SHEET.stoneR > SHEET.backX;
    const offSide = Math.abs(s.y) - SHEET.stoneR > SHEET.halfWidth;
    const shortOfHog = s === delivered && !s.touched
      && s.x + SHEET.stoneR < SHEET.farHogX;
    if (beyondBack || offSide || shortOfHog) {
      s.out = true; s.outReason = beyondBack ? 'through the house'
        : offSide ? 'off the sheet' : 'short of the hog line';
      removed.push(s);
    }
  }
  return removed;
}

export function anyMoving(stones) {
  return stones.some((s) => s.moving && !s.out);
}

// Score an end: the team with the closest stone counts every stone of
// theirs closer than the opponent's best. Blank end: nobody scores.
export function scoreEnd(stones) {
  const counting = stones.filter(inHouse)
    .map((s) => ({ stone: s, d: distToButton(s) }))
    .sort((p, q) => p.d - q.d);
  if (!counting.length) return { team: -1, points: 0, counting: [] };
  const best = counting[0];
  const rivalBest = counting.find((c) => c.stone.team !== best.stone.team);
  const limit = rivalBest ? rivalBest.d : Infinity;
  const scorers = counting.filter((c) => c.stone.team === best.stone.team && c.d < limit);
  return { team: best.stone.team, points: scorers.length, counting: scorers };
}

// Who is counting right now, for the live "lying" indicator.
export function lyingShot(stones) {
  const inPlay = stones.filter(inHouse)
    .sort((a, b) => distToButton(a) - distToButton(b));
  if (!inPlay.length) return null;
  const scored = scoreEnd(stones);
  return { team: scored.team, points: scored.points, stone: inPlay[0] };
}

// Simulate a whole delivery on cloned stones. Used for the trajectory
// preview, the AI's shot search and challenge judging. sweepAt(speed)
// returns 0..1. Returns final stones plus the delivered stone's path.
export function simulateShot(stones, shot, sweepAt = null, maxSeconds = 26) {
  const sim = cloneStones(stones);
  const delivered = makeStone(shot.team, SHEET.hackX, 0);
  delivered.vx = Math.cos(shot.angle) * shot.speed;
  delivered.vy = Math.sin(shot.angle) * shot.speed;
  delivered.spin = shot.spin;
  delivered.moving = true;
  delivered.delivered = true;
  sim.push(delivered);
  const path = [{ x: delivered.x, y: delivered.y }];
  const dt = 1 / 120;
  let t = 0;
  while (anyMoving(sim) && t < maxSeconds) {
    const sweep = sweepAt ? sweepAt(delivered, t) : 0;
    stepStones(sim, dt, sweep, delivered.id);
    t += dt;
    if (path.length === 0 || Math.hypot(delivered.x - path[path.length - 1].x,
      delivered.y - path[path.length - 1].y) > 0.35) {
      path.push({ x: delivered.x, y: delivered.y });
    }
  }
  for (const s of sim) { s.moving = false; s.vx = 0; s.vy = 0; }
  const removed = applyOutOfPlay(sim, delivered);
  return { stones: sim, delivered, path, removed, seconds: t };
}

// The five-rock rule: before the sixth stone of the end, an opponent guard
// in the free-guard zone may not be removed from play. Returns the guard
// that was illegally removed, or null.
export function freeGuardViolation(before, after, throwingTeam, stonesThrown) {
  if (stonesThrown >= SHEET.guardZoneStones) return null;
  for (const old of before) {
    if (old.team === throwingTeam || !inFreeGuardZone(old)) continue;
    const now = after.find((s) => s.id === old.id);
    if (now && now.out) return old;
  }
  return null;
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function angleTo(fromX, fromY, toX, toY) {
  return Math.atan2(toY - fromY, toX - fromX);
}
