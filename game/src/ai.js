// ai.js — the AI skip. It plans the way a skip does: name the shot the
// end is asking for (draw, guard, freeze, take-out, peel, runback), then
// search angle/weight/curl on the real physics and keep the delivery
// whose resting position best serves that plan. Difficulty is search
// depth plus execution error, so a World skip is beatable but honest.
'use strict';

const AI_LEVELS = [
  { name: 'Club',       samples: 90,  error: 0.020 },
  { name: 'Provincial', samples: 200, error: 0.010 },
  { name: 'World',      samples: 300, error: 0.004 },
];

// How good is this resting position for `team`? Counting stones dominate,
// then shot rock, guards in front of counting stones, and hammer logic:
// with hammer, a blank beats giving up a steal.
function evaluatePosition(stones, team, hasHammer) {
  const mine = stones.filter(s => s.team === team);
  const theirs = stones.filter(s => s.team !== team);
  const { team: scoring, points } = scoreEnd(stones);
  let value = 0;
  if (scoring === team) value += points * 3.0;
  else if (scoring === 1 - team) value -= points * 3.0;
  else value += hasHammer ? 0.35 : -0.1;              // blank-end value
  const myBest = Math.min(...mine.map(distToButton), 9);
  const theirBest = Math.min(...theirs.map(distToButton), 9);
  value += (theirBest - myBest) * 0.55;                // shot-rock pressure
  for (const s of mine) {
    if (inHouse(s)) value += 0.5 - distToButton(s) * 0.16;
    if (inFreeGuardZone(s) && Math.abs(s.y) < 1.1) value += 0.34; // centre guard
  }
  for (const s of theirs) {
    if (inHouse(s)) value -= 0.5 - distToButton(s) * 0.16;
    if (inFreeGuardZone(s) && Math.abs(s.y) < 1.1) value -= 0.30;
  }
  return value;
}

// The plan, in words, for commentary and the shot readout. Early stones
// build the end; late stones protect or attack the count.
function planShot(stones, team, stonesLeft, hasHammer) {
  const { team: scoring, points } = scoreEnd(stones);
  const guards = stones.filter(s => inFreeGuardZone(s));
  if (stonesLeft >= 6 && guards.length === 0 && hasHammer) return 'centre guard';
  if (scoring === 1 - team && points >= 2 && stonesLeft <= 3) return 'take-out';
  if (scoring === team && points >= 1 && stonesLeft <= 2) return 'guard the count';
  if (scoring === 1 - team) return 'draw to the button';
  if (scoring === team) return 'freeze to shot rock';
  return hasHammer ? 'draw for two' : 'draw to the button';
}

function planAiShot(game) {
  const level = AI_LEVELS[game.difficulty];
  const team = game.turn;
  const hasHammer = game.hammer === team;
  const plan = planShot(game.stones, team, game.stonesLeft[team], hasHammer);
  let best = null;
  const rng = mulberry32(game.seed + game.thrown * 7919);
  for (let i = 0; i < level.samples; i++) {
    // Sample around the house and the guards, both turns of curl.
    const targetX = SHEET.houseX + (rng() - 0.62) * 7.5;
    const targetY = (rng() - 0.5) * 3.4;
    const angle = Math.atan2(targetY, targetX - SHEET.hackX) + (rng() - 0.5) * 0.012;
    const speed = 2.55 + rng() * 1.45;
    const curl = rng() < 0.5 ? -1 : 1;
    const { stones } = simulateShot(game.stones, team, angle, speed, curl, game.ice);
    const rested = applyRestRules(stones, stones[stones.length - 1], game.thrown + 1).stones;
    const value = evaluatePosition(rested, team, hasHammer) + rng() * 0.02;
    if (!best || value > best.value) best = { angle, speed, curl, value };
  }
  // Execution error: the skip calls it perfectly, the arm is human.
  best.angle += (rng() - 0.5) * 2 * level.error;
  best.speed *= 1 + (rng() - 0.5) * 2 * level.error * 1.6;
  best.plan = plan;
  return best;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A simple, honest win-probability read for the HUD: score difference,
// ends remaining and hammer, through a logistic curve.
function winProbability(game) {
  const diff = game.score[TEAM.YOU] - game.score[TEAM.OPP];
  const endsLeft = Math.max(0, game.endsTotal - game.end + 1);
  const hammerEdge = game.hammer === TEAM.YOU ? 0.35 : -0.35;
  const z = (diff + hammerEdge) / Math.max(1, Math.sqrt(endsLeft) * 1.15);
  return 1 / (1 + Math.exp(-z));
}
