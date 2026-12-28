// Aurora Ice — sheet geometry, teams, difficulties, ladder and challenges.
// World units are stylised metres: x runs hack -> house, y across the sheet.

export const SHEET = {
  length: 29,          // playable x span drawn on the ice
  halfWidth: 4.5,      // sheet edge at y = +/- halfWidth
  hackX: 1.2,          // delivery point
  nearHogX: 6.0,       // near hog line
  farHogX: 19.8,       // far hog line: a stone must cross it to count
  teeX: 24.5,          // centre of the house (the button)
  backX: 27.4,         // back line
  ringRadii: [2.6, 1.75, 0.9, 0.28], // 12ft, 8ft, 4ft, button
  stoneR: 0.34,
  guardZoneStones: 5,  // five-rock free-guard rule
};

export const PHYSICS = {
  friction: 0.52,        // sliding deceleration, units/s^2
  curlAccel: 0.058,      // peak sideways acceleration from rotation
  restitution: 0.92,     // stone-on-stone bounce
  stopSpeed: 0.045,      // below this a stone is at rest
  sweepFrictionCut: 0.17,// sweeping removes this share of friction
  sweepCurlCut: 0.72,    // ... and this share of curl, holding the line
  minSpeed: 2.4,         // softest delivery (a short guard)
  maxSpeed: 9.6,         // hardest delivery (a peel / runback)
};

export const TEAMS = [
  {
    id: 'aurora', name: 'Aurora', skip: 'You · Skip Aila',
    handle: '#12c2a0', handleDark: '#0a7a63', glow: 'rgba(18,194,160,0.55)',
  },
  {
    id: 'ember', name: 'Ember', skip: 'Ember skip',
    handle: '#ff5a4e', handleDark: '#b23227', glow: 'rgba(255,90,78,0.55)',
  },
];

export const DIFFICULTIES = {
  rookie:   { label: 'Rookie',   aimNoise: 0.020, weightNoise: 0.055, plan: 0.45, sweep: 0.35 },
  club:     { label: 'Club',     aimNoise: 0.011, weightNoise: 0.032, plan: 0.75, sweep: 0.65 },
  champion: { label: 'Champion', aimNoise: 0.005, weightNoise: 0.016, plan: 1.0,  sweep: 0.92 },
};

// The Aurora Circuit: six skips guarding the northern trophy.
export const LADDER = [
  { name: 'Pippa of the Pines',   town: 'Pine Hollow',  difficulty: 'rookie',   ends: 4,
    blurb: 'Throws cheerful draws and the odd accidental guard.' },
  { name: 'Old Man Harju',        town: 'Frost Ferry',  difficulty: 'rookie',   ends: 4,
    blurb: 'Slow ice, slower decisions, surprisingly heavy take-outs.' },
  { name: 'Sister Lumi',          town: 'Candle Bay',   difficulty: 'club',     ends: 6,
    blurb: 'Loves a corner guard and a freeze on your shot stone.' },
  { name: 'The Kettunen Twins',   town: 'Twin Harbours', difficulty: 'club',    ends: 6,
    blurb: 'One calls the line, the other sweeps like a storm.' },
  { name: 'Captain Rime',         town: 'Rimewatch',    difficulty: 'champion', ends: 8,
    blurb: 'Peels guards early and never wastes the hammer.' },
  { name: 'The Aurora Warden',    town: 'Northlight',   difficulty: 'champion', ends: 8,
    blurb: 'Keeper of the trophy. Reads curl like weather.' },
];

// One-shot puzzles: a frozen position, one stone, a clear job.
export const CHALLENGES = [
  { id: 'button', title: 'Kiss the Button', job: 'Draw your stone onto the button.',
    stones: [], goal: 'button' },
  { id: 'guard', title: 'Set the Guard', job: 'Stop a centre guard in front of the house.',
    stones: [], goal: 'guard' },
  { id: 'takeout', title: 'Clear the Shot', job: 'Remove the Ember shot stone from the house.',
    stones: [{ team: 1, x: 24.5, y: 0.15 }], goal: 'remove' },
  { id: 'double', title: 'The Double', job: 'Take out BOTH Ember stones in the house.',
    stones: [{ team: 1, x: 24.2, y: -0.55 }, { team: 1, x: 24.95, y: 0.5 }], goal: 'double' },
  { id: 'freeze', title: 'Freeze to It', job: 'Freeze: stop touching the Ember stone, in front of it.',
    stones: [{ team: 1, x: 24.5, y: 0 }], goal: 'freeze' },
  { id: 'around', title: 'Around the Guard', job: 'Curl around the guard and out-count the Ember stone.',
    stones: [{ team: 1, x: 21.2, y: 0 }, { team: 1, x: 24.9, y: 0.75 }], goal: 'around' },
];

export const SHOT_NAMES = [
  [0.00, 'a whisper guard'], [0.20, 'guard weight'], [0.36, 'draw weight'],
  [0.48, 'hack weight'], [0.62, 'control take-out'], [0.80, 'firm take-out'],
  [0.94, 'peel weight'], [1.01, 'full blast'],
];

export function shotNameFor(power) {
  for (const [limit, name] of SHOT_NAMES) if (power < limit) return name;
  return 'full blast';
}

export function speedForPower(power) {
  return PHYSICS.minSpeed + (PHYSICS.maxSpeed - PHYSICS.minSpeed) * power;
}

export function powerForSpeed(speed) {
  return (speed - PHYSICS.minSpeed) / (PHYSICS.maxSpeed - PHYSICS.minSpeed);
}

// Weight that stops a stone at distance d on clean ice (no sweep, no curl loss).
export function drawSpeed(distance) {
  return Math.sqrt(2 * PHYSICS.friction * Math.max(0, distance));
}
