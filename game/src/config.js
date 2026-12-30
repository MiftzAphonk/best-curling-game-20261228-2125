// config.js — sheet geometry, stone physics constants and shot-weight names.
// The sheet is modelled in metres, hack at the left, house at the right,
// exactly as the top-down view draws it: one coordinate system for the
// physics, the AI planner, the trajectory preview and the renderer.
'use strict';

const SHEET = {
  length: 44,            // metres of ice drawn, hack to back boards
  width: 4.75,           // regulation sheet width
  hackX: 2.2,            // delivery point
  houseX: 38.4,          // button (centre of the house)
  houseR: 1.83,          // 12-foot ring radius
  hogNearX: 8.0,         // near hog line (delivery must cross it in hand)
  hogFarX: 32.4,         // far hog line: stop short untouched and you are out
  backX: 40.9,           // back line: fully past it and the stone is removed
  stoneR: 0.24,          // a touch large, so stones read clearly from above
};

const PHYSICS = {
  friction: 0.12,       // m/s^2 of ice drag on keen ice
  curlRate: 0.009,       // lateral acceleration scale as the stone slows
  restitution: 0.92,     // stone-on-stone elasticity (granite on granite)
  sweepFriction: 0.62,   // sweeping multiplies drag by this…
  sweepCurl: 0.45,       // …and holds the line this much straighter
  stopSpeed: 0.02,       // below this a stone is at rest
  maxWeight: 3.9,        // m/s at full charge: a firm peel
  minWeight: 2.55,       // m/s at a tap: stops short of the hog line
};

// Named weights, the language skips actually call shots in. The gauge in
// the HUD is labelled with these, and the commentary uses them too.
const SHOT_WEIGHTS = [
  { upTo: 0.30, name: 'guard weight' },
  { upTo: 0.52, name: 'draw weight' },
  { upTo: 0.68, name: 'hack weight' },
  { upTo: 0.86, name: 'take-out weight' },
  { upTo: 1.01, name: 'peel weight' },
];

function shotNameForWeight(fraction) {
  for (const w of SHOT_WEIGHTS) if (fraction <= w.upTo) return w.name;
  return 'peel weight';
}

function weightToSpeed(fraction) {
  // Curling weights live in a narrow band: guard and draw differ by a
  // whisper, take-out and peel by a shout. A power curve gives the
  // gauge fine control where draws are made.
  return PHYSICS.minWeight +
    (PHYSICS.maxWeight - PHYSICS.minWeight) * Math.pow(fraction, 1.6);
}

// Ice changes over a game: pebble wears, the sheet quickens and curls a
// little more each end. Ladder rinks start from different baselines.
function iceForEnd(endNumber, rink) {
  const wear = (endNumber - 1) * 0.012;
  return {
    friction: PHYSICS.friction * (rink ? rink.speed : 1) * (1 - wear),
    curl: (rink ? rink.curl : 1) * (1 + wear * 1.6),
    label: wear < 0.02 ? 'keen' : wear < 0.06 ? 'worn-in' : 'slick & swingy',
  };
}

const TEAM = { YOU: 0, OPP: 1 };
const TEAM_COLOURS = ['#e23b3b', '#f5b93f'];
const TEAM_COLOURS_CB = ['#0072b2', '#e69f00']; // colour-blind-safe pair
