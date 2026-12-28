// Aurora Ice — the opposing skip. She reads the house, names a plan
// (draw, guard, freeze, take-out, peel, runback), simulates candidate
// deliveries on the real physics, and throws the best of them with an
// execution error set by her difficulty. No scripted outcomes.

import { SHEET, drawSpeed } from './config.js';
import {
  simulateShot, scoreEnd, inHouse, inFreeGuardZone, isGuard,
  distToButton, angleTo, clamp,
} from './physics.js';

// How good is this position for `team`, roughly in points? Counting
// stones dominate; guards in front of your shot and buried stones add
// value, exposed shot stones the opponent can peel subtract it.
export function evaluatePosition(stones, team, hammerTeam, stonesLeft) {
  const scored = scoreEnd(stones);
  let value = 0;
  if (scored.team === team) value += scored.points * 1.0;
  if (scored.team === 1 - team) value -= scored.points * 1.0;
  const mine = stones.filter((s) => !s.out && s.team === team);
  const theirs = stones.filter((s) => !s.out && s.team !== team);
  const myBest = Math.min(...mine.filter(inHouse).map(distToButton), 99);
  const theirBest = Math.min(...theirs.filter(inHouse).map(distToButton), 99);
  if (myBest < 99) value += 0.35 * Math.max(0, 1 - myBest / SHEET.ringRadii[0]);
  if (theirBest < 99) value -= 0.35 * Math.max(0, 1 - theirBest / SHEET.ringRadii[0]);
  for (const s of mine) {
    if (isGuard(s)) value += myBest < theirBest ? 0.30 : 0.13;
    if (inHouse(s) && guardedBy(stones, s)) value += 0.22;
  }
  for (const s of theirs) {
    if (isGuard(s)) value -= theirBest < myBest ? 0.30 : 0.13;
    if (inHouse(s) && guardedBy(stones, s)) value -= 0.22;
  }
  // Last stone is precious: holding hammer with stones to come is worth
  // a fraction, and a blank end keeps it.
  if (hammerTeam === team) value += 0.18 + 0.05 * stonesLeft;
  else value -= 0.18;
  if (scored.team === -1 && hammerTeam === team) value += 0.12;
  return value;
}

function guardedBy(stones, stone) {
  return stones.some((g) => g !== stone && !g.out && g.team === stone.team
    && isGuard(g) && Math.abs(g.y - stone.y) < 0.75 && g.x < stone.x);
}

// Candidate deliveries for a plan. Aim is corrected for expected curl:
// to finish at a target with spin s, start the stone up-ice of it.
function aimFor(targetX, targetY, spin, speed) {
  const curlDrift = spin * 1.12 * clamp(drawSpeed(SHEET.teeX - SHEET.hackX) / speed, 0.35, 1.25);
  return angleTo(SHEET.hackX, 0, targetX, targetY - curlDrift);
}

function candidates(state, team) {
  const list = [];
  const stones = state.stones;
  const theirs = stones.filter((s) => !s.out && s.team !== team);
  const mine = stones.filter((s) => !s.out && s.team === team);
  const theirShot = theirs.filter(inHouse).sort((a, b) => distToButton(a) - distToButton(b))[0];
  const myShot = mine.filter(inHouse).sort((a, b) => distToButton(a) - distToButton(b))[0];
  const lastStone = state.stonesLeft[team] === 1;
  const add = (plan, label, targetX, targetY, speed, spin) => {
    list.push({ plan, label, angle: aimFor(targetX, targetY, spin, speed), speed, spin, team });
  };

  // Draws: to the button, to out-count, or buried behind a guard.
  const drawTargets = [[SHEET.teeX, 0], [SHEET.teeX - 0.4, 0.55], [SHEET.teeX - 0.4, -0.55],
    [SHEET.teeX + 0.55, 0.4], [SHEET.teeX + 0.55, -0.4]];
  if (theirShot && distToButton(theirShot) < 1.4) {
    drawTargets.unshift([theirShot.x - 0.25, theirShot.y + (theirShot.y >= 0 ? -0.8 : 0.8)]);
  }
  for (const [tx, ty] of drawTargets) {
    for (const spin of [0.75, -0.75]) {
      add('draw', 'draws to the house', tx, ty,
        drawSpeed(Math.hypot(tx - SHEET.hackX, ty)) * 1.01, spin);
    }
  }
  // Guards: centre and corner, protecting a lead or setting up a steal.
  for (const gy of [0, 1.15, -1.15]) {
    for (const spin of [0.5, -0.5]) {
      add('guard', gy === 0 ? 'sets a centre guard' : 'sets a corner guard',
        SHEET.farHogX + 1.5, gy, drawSpeed(SHEET.farHogX + 1.5 - SHEET.hackX) * 1.005, spin);
    }
  }
  // Freeze onto the opponent's shot stone.
  if (theirShot) {
    for (const spin of [0.6, -0.6]) {
      add('freeze', 'freezes to your shot stone', theirShot.x - SHEET.stoneR * 2 - 0.02,
        theirShot.y, drawSpeed(theirShot.x - SHEET.hackX) * 1.02, spin);
    }
  }
  // Take-outs on every opposing stone that matters, plus guard peels
  // once the free-guard rule lifts, and runbacks through a guard.
  const targets = theirs.filter((s) => inHouse(s) || inFreeGuardZone(s));
  for (const t of targets) {
    const guardTarget = inFreeGuardZone(t) && !inHouse(t);
    if (guardTarget && state.thrown < SHEET.guardZoneStones) continue;
    for (const weight of [6.4, 7.4, 8.4]) {
      for (const spin of [0.35, -0.35]) {
        const plan = guardTarget ? 'peel' : 'takeout';
        const label = guardTarget ? 'peels the guard' : 'calls the take-out';
        // Hit slightly to one side so the shooter rolls to cover.
        add(plan, label, t.x, t.y + (t.y >= 0 ? -0.10 : 0.10), weight, spin);
      }
    }
    if (guardTarget && theirShot) {
      add('runback', 'drives the guard back', t.x, t.y, 8.8, t.y >= 0 ? -0.2 : 0.2);
    }
  }
  // With hammer and the last stone, a blank can be the right call; the
  // evaluator prices it through the hammer term on a through-house shot.
  if (lastStone && state.hammer === team && !theirShot && myShot) {
    add('blank', 'throws through to keep hammer', SHEET.teeX + 4, 2.2, 7.8, 0.4);
  }
  return list;
}

// Pick and throw: simulate each candidate, keep the best few, then let
// difficulty decide how close to perfect the execution is.
export function chooseAiShot(state, team, difficulty, rng = Math.random) {
  const pool = candidates(state, team);
  const scored = pool.map((shot) => {
    const result = simulateShot(state.stones, shot);
    let value = evaluatePosition(result.stones, team, state.hammer,
      state.stonesLeft[team] - 1);
    if (result.delivered.out) value -= 0.45;
    return { shot, value };
  }).sort((a, b) => b.value - a.value);
  // Weaker skips sometimes pick the second or third idea on the board.
  let pick = scored[0];
  const roll = rng();
  if (roll > difficulty.plan && scored.length > 2) {
    pick = scored[1 + Math.floor(rng() * Math.min(4, scored.length - 1))];
  }
  const shot = { ...pick.shot };
  shot.angle += gauss(rng) * difficulty.aimNoise;
  shot.speed *= 1 + gauss(rng) * difficulty.weightNoise;
  shot.spin = clamp(shot.spin + gauss(rng) * 0.08, -1, 1);
  shot.label = pick.shot.label;
  shot.plan = pick.shot.plan;
  shot.expected = pick.value;
  return shot;
}

// Should the AI sweep its own stone right now? Sweep to hold the line
// and carry weight on draws; let take-outs run.
export function aiWantsSweep(shot, stone, difficulty, rng = Math.random) {
  if (!stone.moving) return false;
  if (shot.plan === 'takeout' || shot.plan === 'peel' || shot.plan === 'runback') {
    return stone.x < SHEET.farHogX && rng() < difficulty.sweep * 0.4;
  }
  const speed = Math.hypot(stone.vx, stone.vy);
  return speed < 3.4 && stone.x > SHEET.nearHogX && rng() < difficulty.sweep;
}

function gauss(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
