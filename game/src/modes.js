// modes.js — the Aurora Ladder's eight skips, eight one-stone shot
// challenges, practice drills, and the commentary voice. Each rival has
// a home rink: its ice speed and curl shape the whole match.
'use strict';

const LADDER = [
  { name: 'Maren of the Fjord',   club: 'Tromsø Granite Club',  difficulty: 0, rink: { speed: 1.04, curl: 0.9 },  note: 'Draws first, asks questions later.' },
  { name: 'Old Tam Broom',        club: 'Kirkcaldy Curling Co.', difficulty: 0, rink: { speed: 1.0,  curl: 1.0 },  note: 'Sixty years on the same sheet.' },
  { name: 'Yuki Snowline',        club: 'Kitami Ice Hall',       difficulty: 1, rink: { speed: 0.97, curl: 1.05 }, note: 'Freezes to shot rock like frost.' },
  { name: 'The Peel Twins',       club: 'Winnipeg Roaring Game', difficulty: 1, rink: { speed: 1.02, curl: 0.95 }, note: 'Every guard is a personal insult.' },
  { name: 'Ingrid Hammerfall',    club: 'Härnösand CK',          difficulty: 1, rink: { speed: 0.95, curl: 1.12 }, note: 'Blanks ends until the hammer sings.' },
  { name: 'Captain Aurora',       club: 'Yellowknife Polar CC',  difficulty: 2, rink: { speed: 0.93, curl: 1.18 }, note: 'Plays the swing nobody else sees.' },
  { name: 'Silas Runback',        club: 'Duluth Curling Club',   difficulty: 2, rink: { speed: 0.96, curl: 1.08 }, note: 'Turns your guard into his take-out.' },
  { name: 'The Button Keeper',    club: 'Stirling Peak Rink',    difficulty: 2, rink: { speed: 0.90, curl: 1.25 }, note: 'Champion. The button is guarded.' },
];

// Challenge setups: stones already in play (team, x, y in metres), the
// brief, and a check on the resting position. One stone solves each.
const CHALLENGES = [
  { title: '1 · Draw the button', brief: 'Empty house. Sit on the button.',
    stones: [], check: g => countingStones(g.stones).some(s => s.team === 0 && distToButton(s) < 0.45) },
  { title: '2 · Around the guard', brief: 'Their centre guard blocks the line. Curl around it and count.',
    stones: [[1, 35.2, 0]], check: g => scoreEnd(g.stones).team === 0 },
  { title: '3 · The take-out', brief: 'They sit shot rock. Remove it and stay.',
    stones: [[1, 38.4, 0.1]], check: g => scoreEnd(g.stones).team === 0 && !g.stones.some(s => s.team === 1 && inHouse(s)) },
  { title: '4 · Freeze', brief: 'Freeze tight to their shot stone without moving it out.',
    stones: [[1, 38.1, -0.2]], check: g => g.stones.some(s => s.team === 0 && inHouse(s) && distToButton(s) < 0.85) },
  { title: '5 · Double trouble', brief: 'Two of theirs count. Score, or at least blank their two.',
    stones: [[1, 38.2, 0.35], [1, 38.7, -0.4]], check: g => scoreEnd(g.stones).team !== 1 || scoreEnd(g.stones).points < 2 },
  { title: '6 · The runback', brief: 'Your guard is the weapon: run it back onto shot rock.',
    stones: [[0, 35.6, 0.15], [1, 38.35, 0.05]], check: g => scoreEnd(g.stones).team === 0 },
  { title: '7 · Corner guard', brief: 'You count one. Protect it with a corner guard.',
    stones: [[0, 38.5, 0.55]], check: g => g.stones.some(s => s.team === 0 && inFreeGuardZone(s) && Math.abs(s.y) > 0.7) && scoreEnd(g.stones).team === 0 },
  { title: '8 · Championship stone', brief: 'Last stone, down one: score two to win the title.',
    stones: [[1, 38.0, -0.5], [0, 38.75, 0.45], [1, 35.4, 0.1]],
    check: g => scoreEnd(g.stones).team === 0 && scoreEnd(g.stones).points >= 2 },
];

const DRILLS = [
  { name: 'Button draws', brief: 'Five draws. Finish inside the 4-foot ring.' },
  { name: 'Guard placement', brief: 'Five centre guards, hog line to house.' },
  { name: 'Take-out ladder', brief: 'Remove the target stone, stay in the house.' },
];

const COMMENTARY = {
  guard: ['A guard goes up — the house has a gatekeeper now.',
          'Centre guard. Somebody is planning two.'],
  draw: ['Draw weight, curling late…', 'That one is hunting the button.'],
  takeout: ['Take-out weight! Granite meets granite.',
            'Called the peel and meant it.'],
  blank: ['Blank end — hammer stays where it is. Patience is a strategy.'],
  steal: ['A steal! Points without the hammer sting twice.'],
  big: ['A crooked number on the board — that end will be talked about.'],
  hog: ['Hogged. The far line is unforgiving.'],
  sweep: ['Sweeping hard — holding the line, carrying the stone.'],
};

function commentaryFor(kind, rng) {
  const lines = COMMENTARY[kind] || COMMENTARY.draw;
  return lines[Math.floor((rng || Math.random)() * lines.length)];
}

function loadLadderProgress() {
  try { return JSON.parse(localStorage.getItem('aurora-ladder') || '[]'); }
  catch (e) { return []; }
}
function saveLadderWin(index) {
  const done = loadLadderProgress();
  if (!done.includes(index)) done.push(index);
  try { localStorage.setItem('aurora-ladder', JSON.stringify(done)); } catch (e) {}
  return done;
}
