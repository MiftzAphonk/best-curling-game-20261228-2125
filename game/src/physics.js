// physics.js — stone motion: ice friction, curl that grows as a stone
// slows, sweeping that carries and straightens, elastic stone-on-stone
// collisions, and the removal rules (hog line, back line, sidelines,
// five-rock free-guard zone). Pure functions over plain stone objects so
// the AI planner and the trajectory preview run the identical model.
'use strict';

let nextStoneId = 1;
function makeStone(team, x, y) {
  return { id: nextStoneId++, team, x, y, vx: 0, vy: 0, curl: 1, spin: 0,
           moving: false, delivered: false, touched: false, guard: false,
           trail: [] };
}

function stoneSpeed(s) { return Math.hypot(s.vx, s.vy); }
function distToButton(s) { return Math.hypot(s.x - SHEET.houseX, s.y); }
function inHouse(s) { return distToButton(s) <= SHEET.houseR + SHEET.stoneR; }
function inFreeGuardZone(s) {
  return s.x > SHEET.hogFarX && s.x < SHEET.houseX - SHEET.houseR &&
         Math.abs(s.y) < SHEET.width / 2 && !inHouse(s);
}

// One physics step. `sweeping` applies only to the delivered stone while
// the player holds the brush down; the brush trail is recorded for render.
function stepPhysics(stones, dt, ice, sweepingId) {
  let anyMoving = false;
  for (const s of stones) {
    const speed = stoneSpeed(s);
    if (speed <= PHYSICS.stopSpeed) { s.vx = 0; s.vy = 0; s.moving = false; continue; }
    s.moving = true; anyMoving = true;
    const swept = s.id === sweepingId;
    const drag = ice.friction * (swept ? PHYSICS.sweepFriction : 1);
    // Curl: lateral acceleration perpendicular to travel, stronger as the
    // stone slows — the last metres bend the most, as on real ice.
    const curlAccel = PHYSICS.curlRate * ice.curl * s.curl *
      (swept ? PHYSICS.sweepCurl : 1) * Math.min(1.8, 1.1 / Math.max(speed, 0.4));
    const ux = s.vx / speed, uy = s.vy / speed;
    s.vx += (-uy * curlAccel) * dt;
    s.vy += (ux * curlAccel) * dt;
    const newSpeed = Math.max(0, speed - drag * dt);
    const scale = newSpeed / Math.max(stoneSpeed(s), 1e-9);
    s.vx *= scale; s.vy *= scale;
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.spin += s.curl * dt * (0.6 + speed);
    if (swept && s.trail.length < 900) s.trail.push({ x: s.x, y: s.y });
  }
  resolveCollisions(stones);
  return anyMoving;
}

// Elastic collisions with positional separation; a struck stone inherits
// a little of the striker's curl, which is how runbacks and freezes live.
function resolveCollisions(stones) {
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i], b = stones[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy, min = SHEET.stoneR * 2;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      const impulse = rel * PHYSICS.restitution;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      a.touched = b.touched = true;
      b.curl = a.curl; a.curl = a.curl * 0.6;
      if (typeof onStoneContact === 'function') onStoneContact(a, b, rel);
    }
  }
}

// Simulate a delivery to rest without touching the live game. Returns the
// final stone list; the AI and the preview both judge shots this way.
function simulateShot(stones, team, angle, speed, curl, ice) {
  const copy = stones.map(s => ({ ...s, vx: 0, vy: 0, trail: [] }));
  const shot = makeStone(team, SHEET.hackX, 0);
  shot.vx = Math.cos(angle) * speed;
  shot.vy = Math.sin(angle) * speed;
  shot.curl = curl; shot.delivered = true;
  copy.push(shot);
  const dt = 1 / 60;
  for (let t = 0; t < 40; t += dt) {
    if (!stepPhysics(copy, dt, ice, -1)) break;
  }
  return { stones: copy, shot };
}

// After everything rests: remove stones out of play and apply the rules.
// Returns { removed, notes } so commentary can explain every removal.
function applyRestRules(stones, delivered, stonesThrownThisEnd) {
  const removed = [], notes = [];
  const keep = [];
  for (const s of stones) {
    const outSide = Math.abs(s.y) > SHEET.width / 2 + SHEET.stoneR;
    const outBack = s.x - SHEET.stoneR > SHEET.backX;
    const hogged = s === delivered && !s.touched &&
                   s.x + SHEET.stoneR < SHEET.hogFarX;
    if (outSide || outBack) { removed.push(s); notes.push('out of play'); }
    else if (hogged) { removed.push(s); notes.push('hogged — removed'); }
    else keep.push(s);
  }
  // Five-rock rule: before the sixth stone, an opponent guard in the
  // free-guard zone may not be removed; if it was, it is restored and
  // the delivered stone is taken out instead.
  if (stonesThrownThisEnd < 6 && delivered) {
    const guardRemoved = removed.find(s => s !== delivered && s.guard &&
                                           s.team !== delivered.team);
    if (guardRemoved) {
      guardRemoved.x = guardRemoved.guardX; guardRemoved.y = guardRemoved.guardY;
      keep.push(guardRemoved);
      const idx = keep.indexOf(delivered);
      if (idx >= 0) { keep.splice(idx, 1); removed.push(delivered); }
      notes.push('free-guard rule — guard restored');
    }
  }
  for (const s of keep) {
    s.guard = inFreeGuardZone(s);
    if (s.guard) { s.guardX = s.x; s.guardY = s.y; }
  }
  return { stones: keep, removed, notes };
}

// End scoring: only the closest team scores, one per stone inside the
// rival's best. Returns { team, points } with team -1 for a blank end.
function scoreEnd(stones) {
  const inPlay = stones.filter(inHouse)
    .sort((a, b) => distToButton(a) - distToButton(b));
  if (!inPlay.length) return { team: -1, points: 0 };
  const winner = inPlay[0].team;
  let points = 0;
  for (const s of inPlay) { if (s.team !== winner) break; points++; }
  return { team: winner, points };
}

function countingStones(stones) {
  const { team, points } = scoreEnd(stones);
  if (team < 0) return [];
  return stones.filter(s => s.team === team && inHouse(s))
    .sort((a, b) => distToButton(a) - distToButton(b)).slice(0, points);
}
