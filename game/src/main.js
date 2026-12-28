// Aurora Ice — game flow: matches against the Ember skip, the Aurora
// Circuit ladder, one-shot challenges, delivery input, sweeping,
// scoring, hammer, replay and every overlay panel.

import {
  SHEET, TEAMS, DIFFICULTIES, LADDER, CHALLENGES,
  shotNameFor, speedForPower, powerForSpeed, drawSpeed,
} from './config.js';
import {
  makeStone, cloneStones, stepStones, applyOutOfPlay, anyMoving,
  scoreEnd, lyingShot, simulateShot, freeGuardViolation,
  inHouse, inFreeGuardZone, distToButton, clamp,
} from './physics.js';
import { chooseAiShot, aiWantsSweep } from './ai.js';
import { drawScene, worldToScreen, screenToWorld, VIEW } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('sheet');
const ctx = canvas.getContext('2d');
const el = (id) => document.getElementById(id);
const sound = new SoundBank();

const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem('aurora-ice-' + key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('aurora-ice-' + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  },
};

const settings = Object.assign(
  { difficulty: 'club', ends: 8, stones: 8, sound: true, preview: true },
  store.get('settings', {}));
let campaignUnlocked = store.get('campaign', 1);
let challengeStars = store.get('stars', {});
let stats = Object.assign(
  { matches: 0, wins: 0, endsWon: 0, takeouts: 0, drawsInHouse: 0, bestMargin: 0 },
  store.get('stats', {}));

const game = {
  mode: 'match', phase: 'menu', stones: [], trails: [], particles: [],
  end: 1, totalEnds: settings.ends, stonesPerEnd: settings.stones,
  scores: [0, 0], endScores: [], hammer: 1, turn: 0, thrown: 0,
  stonesLeft: [settings.stones, settings.stones],
  aimAngle: 0, curl: 0.5, power: 0, charging: false,
  sweeping: 0, stamina: 1, slidingStone: null, shotStoneId: -1,
  lying: null, previewPath: null, replayGhost: null,
  opponent: null, difficulty: DIFFICULTIES[settings.difficulty],
  challenge: null, demoFreeze: false, paused: false,
  message: '', lastShot: null, aiTimer: 0, aiShot: null,
  beforeShot: null, sweepSoundAt: 0, previewAt: 0,
};

const keys = new Set();
let bannerUntil = 0;
let replay = null;

function saveSettings() { store.set('settings', settings); }
function saveStats() { store.set('stats', stats); }

function setMessage(text) {
  game.message = text;
  el('message').textContent = text;
}

function showBanner(text, seconds = 2.4) {
  const banner = el('banner');
  banner.textContent = text;
  banner.classList.remove('hidden');
  bannerUntil = performance.now() + seconds * 1000;
}

function hideOverlay() { el('overlay').classList.add('hidden'); el('overlay').innerHTML = ''; }

function showOverlay(html) {
  const overlay = el('overlay');
  overlay.innerHTML = `<div class="panel">${html}</div>`;
  overlay.classList.remove('hidden');
}

// ---------------------------------------------------------------- match flow

function startMatch(options = {}) {
  game.mode = options.mode || 'match';
  game.opponent = options.opponent || null;
  game.difficulty = DIFFICULTIES[options.difficulty || settings.difficulty];
  game.totalEnds = options.ends || settings.ends;
  game.stonesPerEnd = settings.stones;
  game.scores = [0, 0];
  game.endScores = [];
  game.end = 1;
  game.hammer = 1; // Ember holds hammer first; Aurora throws first stone.
  game.challenge = null;
  game.demoFreeze = false;
  hideOverlay();
  sound.stopPad();
  startEnd();
  showBanner(game.opponent ? `Aurora vs ${game.opponent.name}` : 'Aurora vs Ember', 2.2);
}

function startEnd() {
  game.stones = [];
  game.trails = [];
  game.thrown = 0;
  game.stonesLeft = [game.stonesPerEnd, game.stonesPerEnd];
  game.turn = 1 - game.hammer;
  game.lying = null;
  game.shotStoneId = -1;
  game.lastShot = null;
  resetAim();
  beginTurn();
  updateScoreboard();
}

function resetAim() {
  game.curl = 0.5;
  game.aimAngle = -game.curl * 0.047;
  game.power = 0;
  game.charging = false;
  game.stamina = 1;
  game.sweeping = 0;
}

function beginTurn() {
  game.slidingStone = null;
  game.sweeping = 0;
  game.stamina = 1;
  updateLying();
  updateScoreboard();
  if (game.mode === 'challenge') {
    game.phase = 'aim';
    setMessage(game.challenge.job + ' Aim, curl, hold Space for weight, release.');
    return;
  }
  if (game.turn === 0) {
    game.phase = 'aim';
    resetAimKeepCurl();
    const hammerNote = game.stonesLeft[0] === 1 && game.hammer === 0
      ? ' Last stone with hammer — make it count.' : '';
    setMessage(`Your stone ${game.stonesPerEnd - game.stonesLeft[0] + 1} of ${game.stonesPerEnd}.`
      + ` Aim with the mouse, Q/E for curl, hold Space for weight.${hammerNote}`);
  } else {
    game.phase = 'ai';
    game.aiTimer = 1.05;
    game.aiShot = chooseAiShot(game, 1, game.difficulty);
    setMessage(`${opponentName()} studies the house…`);
  }
}

function resetAimKeepCurl() {
  game.aimAngle = -game.curl * 0.047;
  game.power = 0;
  game.charging = false;
}

function opponentName() {
  return game.opponent ? game.opponent.name : 'The Ember skip';
}

function deliver(team, shot) {
  game.beforeShot = cloneStones(game.stones);
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.vx = Math.cos(shot.angle) * shot.speed;
  stone.vy = Math.sin(shot.angle) * shot.speed;
  stone.spin = shot.spin;
  stone.moving = true;
  stone.delivered = true;
  game.stones.push(stone);
  game.slidingStone = stone;
  game.phase = 'sliding';
  game.previewPath = null;
  if (game.mode !== 'challenge') {
    game.stonesLeft[team] -= 1;
    game.thrown += 1;
  }
  game.currentTrail = { points: [{ x: stone.x, y: stone.y }], swept: false, alpha: 0.95 };
  game.trails.push(game.currentTrail);
  if (game.trails.length > 3) game.trails.shift();
  game.lastShot = { team, path: game.currentTrail.points, plan: shot.plan || 'player' };
  sound.release();
  sound.startSlide();
  updateScoreboard();
}

function playerDeliver() {
  const speed = speedForPower(Math.max(0.04, game.power));
  setMessage(`Away it goes — ${shotNameFor(game.power)}, `
    + `${game.curl > 0.05 ? 'out-turn' : game.curl < -0.05 ? 'in-turn' : 'no turn'}. `
    + 'Hold S or the mouse to sweep!');
  deliver(0, { angle: game.aimAngle, speed, spin: game.curl, plan: 'player' });
  game.power = 0;
  game.charging = false;
}

function finishShot() {
  const stone = game.slidingStone;
  sound.stopSlide();
  const removed = applyOutOfPlay(game.stones, stone);
  // Five-rock rule: an early guard removal is undone, stone forfeited.
  const violation = game.mode === 'challenge' ? null
    : freeGuardViolation(game.beforeShot, game.stones, stone.team, game.thrown - 1);
  let note = '';
  if (violation) {
    game.stones = game.beforeShot;
    note = 'Free-guard rule! That guard was protected — stones restored, delivery forfeited.';
    showBanner('FREE-GUARD RULE', 2.2);
  } else {
    const outNames = removed.map((s) => `${TEAMS[s.team].name} stone ${s.outReason}`);
    if (outNames.length) note = outNames.join('; ') + '.';
    if (stone.team === 0) recordPlayerShot(stone, removed);
  }
  game.slidingStone = null;
  game.sweeping = 0;
  updateLying();
  if (game.mode === 'challenge') { judgeChallenge(stone, note); return; }
  if (game.stonesLeft[0] === 0 && game.stonesLeft[1] === 0) {
    endEnd(note);
    return;
  }
  game.turn = 1 - game.turn;
  if (note) setMessage(note);
  beginTurn();
  if (note && game.turn === 0) setMessage(note + ' Your turn.');
}

function recordPlayerShot(stone, removed) {
  if (removed.some((s) => s.team === 1)) stats.takeouts += 1;
  if (!stone.out && inHouse(stone)) stats.drawsInHouse += 1;
  saveStats();
}

function updateLying() {
  game.lying = lyingShot(game.stones);
  game.shotStoneId = game.lying ? game.lying.stone.id : -1;
}

function endEnd(note) {
  const result = scoreEnd(game.stones);
  game.endScores.push(result.team === 0 ? [result.points, 0]
    : result.team === 1 ? [0, result.points] : [0, 0]);
  if (result.team >= 0) game.scores[result.team] += result.points;
  if (result.team === 0) { stats.endsWon += 1; saveStats(); }
  const hammerBefore = game.hammer;
  if (result.team >= 0) game.hammer = 1 - result.team; // scorer gives up hammer
  updateScoreboard();
  game.phase = 'endover';
  const headline = result.team === -1
    ? `Blank end — ${TEAMS[hammerBefore].name} keeps the hammer`
    : `${TEAMS[result.team].name} scores ${result.points}`;
  showBanner(headline.toUpperCase(), 2.6);
  if (result.team === 0) sound.chime(result.points);
  else if (result.team === 1) sound.lowBell();
  const lastEnd = game.end >= game.totalEnds;
  const decided = lastEnd && game.scores[0] !== game.scores[1];
  const extra = lastEnd && game.scores[0] === game.scores[1];
  setTimeout(() => {
    if (decided) { finishMatch(); return; }
    showOverlay(`
      <h2>${headline}</h2>
      <p class="tagline">After end ${game.end}: Aurora ${game.scores[0]} — ${game.scores[1]} Ember</p>
      <p>${note || ''} ${extra ? 'Tied! An extra end decides it — hammer stays where it is.'
        : `${TEAMS[game.hammer].name} holds the hammer for end ${game.end + 1} and throws last.`}</p>
      ${endScoreTable()}
      <div class="menuGrid"><button class="primary" id="ovNext">${extra ? 'Play the extra end' : 'Next end'}</button></div>`);
    el('ovNext').addEventListener('click', () => {
      sound.click(); hideOverlay();
      game.end += 1;
      if (extra) game.totalEnds += 1;
      startEnd();
    });
  }, 900);
}

function endScoreTable() {
  let head = '<th></th>', aurora = '<td class="teamName">Aurora</td>', ember = '<td class="teamName">Ember</td>';
  for (let i = 0; i < game.totalEnds; i++) {
    head += `<th>${i + 1}</th>`;
    const pair = game.endScores[i];
    aurora += `<td>${pair ? pair[0] : '·'}</td>`;
    ember += `<td>${pair ? pair[1] : '·'}</td>`;
  }
  return `<div id="scoreboard"><table><tr>${head}<th>Total</th></tr>`
    + `<tr>${aurora}<td class="total">${game.scores[0]}</td></tr>`
    + `<tr>${ember}<td class="total">${game.scores[1]}</td></tr></table></div>`;
}

function finishMatch() {
  game.phase = 'matchover';
  const won = game.scores[0] > game.scores[1];
  stats.matches += 1;
  if (won) stats.wins += 1;
  stats.bestMargin = Math.max(stats.bestMargin, game.scores[0] - game.scores[1]);
  saveStats();
  let campaignNote = '';
  if (game.mode === 'campaign' && game.opponent) {
    const index = LADDER.indexOf(game.opponent);
    if (won && index + 2 > campaignUnlocked) {
      campaignUnlocked = Math.min(LADDER.length, index + 2);
      store.set('campaign', campaignUnlocked);
      campaignNote = index + 1 < LADDER.length
        ? `<p class="tagline">Circuit progress: ${LADDER[index + 1].name} of ${LADDER[index + 1].town} is next.</p>`
        : '<p class="tagline">You hold the Aurora Trophy. The northern lights approve.</p>';
    }
  }
  if (won) sound.chime(4); else sound.lowBell();
  showBanner(won ? 'AURORA WINS' : 'EMBER WINS', 3);
  showOverlay(`
    <h2>${won ? 'Aurora wins!' : 'Ember takes it'}</h2>
    <p class="tagline">Final score — Aurora ${game.scores[0]} · ${game.scores[1]} Ember`
    + `${game.opponent ? ` against ${game.opponent.name}` : ''}</p>
    ${campaignNote}
    ${endScoreTable()}
    <p>Career: ${stats.wins} wins in ${stats.matches} matches · ${stats.takeouts} take-outs`
    + ` · ${stats.drawsInHouse} draws finished in the house.</p>
    <div class="menuGrid">
      <button class="primary" id="ovRematch">Rematch</button>
      <button id="ovMenu">Main menu</button>
    </div>`);
  el('ovRematch').addEventListener('click', () => {
    sound.click();
    startMatch({ mode: game.mode, opponent: game.opponent,
      difficulty: difficultyKey(game.difficulty), ends: game.totalEnds });
  });
  el('ovMenu').addEventListener('click', () => { sound.click(); showMenu(); });
}

function difficultyKey(diff) {
  return Object.keys(DIFFICULTIES).find((k) => DIFFICULTIES[k] === diff) || 'club';
}

// ---------------------------------------------------------------- challenges

function startChallenge(challenge) {
  game.mode = 'challenge';
  game.challenge = challenge;
  game.opponent = null;
  game.end = 1; game.totalEnds = 1;
  game.scores = [0, 0]; game.endScores = [];
  game.hammer = 0; game.turn = 0; game.thrown = 0;
  game.stonesLeft = [1, 0];
  game.stones = challenge.stones.map((s) => makeStone(s.team, s.x, s.y));
  game.trails = [];
  game.demoFreeze = false;
  resetAim();
  hideOverlay();
  sound.stopPad();
  beginTurn();
  showBanner(challenge.title.toUpperCase(), 2);
  updateScoreboard();
}

function judgeChallenge(stone, note) {
  const challenge = game.challenge;
  const emberInHouse = game.stones.filter((s) => s.team === 1 && inHouse(s));
  let stars = 0, verdict = '';
  if (challenge.goal === 'button') {
    const d = stone.out ? 99 : distToButton(stone);
    stars = d < 0.35 ? 3 : d < 0.9 ? 2 : inHouse(stone) ? 1 : 0;
    verdict = `Your stone finished ${d === 99 ? 'out of play' : d.toFixed(2) + ' from the button'}.`;
  } else if (challenge.goal === 'guard') {
    const good = !stone.out && inFreeGuardZone(stone) && Math.abs(stone.y) < 1.0;
    stars = good && Math.abs(stone.y) < 0.45 ? 3 : good ? 2 : inFreeGuardZone(stone) ? 1 : 0;
    verdict = good ? 'A tidy centre guard, right on the line.' : 'That is not guarding the house.';
  } else if (challenge.goal === 'remove' || challenge.goal === 'double') {
    const cleared = emberInHouse.length === 0;
    const stayed = !stone.out && inHouse(stone);
    stars = cleared && stayed ? 3 : cleared ? 2 : emberInHouse.length < challenge.stones.length ? 1 : 0;
    verdict = cleared ? (stayed ? 'Cleared out — and your shooter stayed. Textbook.'
      : 'Cleared, though your shooter rolled away.') : 'Ember still counts in the house.';
  } else if (challenge.goal === 'freeze') {
    const target = game.stones.find((s) => s.team === 1);
    const gap = stone.out ? 99 : Math.hypot(stone.x - target.x, stone.y - target.y);
    stars = gap < 0.78 && stone.x < target.x ? 3 : gap < 1.05 ? 2 : inHouse(stone) ? 1 : 0;
    verdict = `You stopped ${gap === 99 ? 'out of play' : gap.toFixed(2) + ' from their stone'}.`;
  } else if (challenge.goal === 'around') {
    const lying = lyingShot(game.stones);
    stars = lying && lying.team === 0 && distToButton(stone) < 0.8 ? 3
      : lying && lying.team === 0 ? 2 : inHouse(stone) ? 1 : 0;
    verdict = lying && lying.team === 0 ? 'Around the guard and counting. Beautiful curl.'
      : 'The guard still owns that line.';
  }
  game.phase = 'challengeover';
  if (stars > (challengeStars[challenge.id] || 0)) {
    challengeStars[challenge.id] = stars;
    store.set('stars', challengeStars);
  }
  if (stars > 0) sound.chime(stars); else sound.lowBell();
  const index = CHALLENGES.indexOf(challenge);
  showOverlay(`
    <h2>${challenge.title}</h2>
    <p class="tagline">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</p>
    <p>${verdict} ${note || ''}</p>
    <div class="menuGrid">
      <button class="primary" id="ovRetry">Try again</button>
      ${index + 1 < CHALLENGES.length ? '<button id="ovNextCh">Next challenge</button>' : ''}
      <button id="ovMenu">Main menu</button>
    </div>`);
  el('ovRetry').addEventListener('click', () => { sound.click(); startChallenge(challenge); });
  const next = el('ovNextCh');
  if (next) next.addEventListener('click', () => { sound.click(); startChallenge(CHALLENGES[index + 1]); });
  el('ovMenu').addEventListener('click', () => { sound.click(); showMenu(); });
}

// ------------------------------------------------------------------- menus

function showMenu() {
  game.phase = 'menu';
  game.mode = 'match';
  sound.startPad();
  const ladderCards = LADDER.map((rival, i) => {
    const locked = i + 1 > campaignUnlocked;
    return `<button class="card ${locked ? 'locked' : ''}" data-ladder="${i}" ${locked ? 'disabled' : ''}>
      <b>${i + 1}. ${rival.name}</b><span>${rival.town} · ${DIFFICULTIES[rival.difficulty].label} · ${rival.ends} ends</span>
      <span>${locked ? 'Win the previous match to unlock.' : rival.blurb}</span></button>`;
  }).join('');
  const challengeCards = CHALLENGES.map((challenge, i) => {
    const stars = challengeStars[challenge.id] || 0;
    return `<button class="card" data-challenge="${i}"><b>${challenge.title}</b>
      <span>${challenge.job}</span><span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span></button>`;
  }).join('');
  showOverlay(`
    <h2>AURORA ICE</h2>
    <p class="tagline">Curling under the northern lights — draws, guards, freezes and take-outs.</p>
    <div class="menuGrid">
      <button class="primary" id="ovPlay">Play a match</button>
      <button id="ovDemo">Watch the demo stone</button>
      <button id="ovHelp">How to play</button>
    </div>
    <div class="settingsRow">
      <label>Opponent <select id="setDifficulty">
        ${Object.entries(DIFFICULTIES).map(([key, d]) =>
          `<option value="${key}" ${settings.difficulty === key ? 'selected' : ''}>${d.label}</option>`).join('')}
      </select></label>
      <label>Ends <select id="setEnds">
        ${[4, 6, 8, 10].map((n) => `<option ${settings.ends === n ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>
      <label>Stones each <select id="setStones">
        ${[6, 8].map((n) => `<option ${settings.stones === n ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>
      <label>Preview <select id="setPreview">
        <option value="on" ${settings.preview ? 'selected' : ''}>On</option>
        <option value="off" ${!settings.preview ? 'selected' : ''}>Off</option>
      </select></label>
    </div>
    <h3>The Aurora Circuit</h3>
    <div class="ladder">${ladderCards}</div>
    <h3>Challenge shots</h3>
    <div class="challenges">${challengeCards}</div>
    <p>Career: ${stats.wins} wins / ${stats.matches} matches · best margin ${stats.bestMargin}
      · ${stats.takeouts} take-outs · ${stats.drawsInHouse} draws in the house</p>`);
  el('ovPlay').addEventListener('click', () => { sound.click(); startMatch(); });
  el('ovDemo').addEventListener('click', () => { sound.click(); setupDemo(); });
  el('ovHelp').addEventListener('click', () => { sound.click(); showHelp(true); });
  el('setDifficulty').addEventListener('change', (e) => { settings.difficulty = e.target.value; saveSettings(); });
  el('setEnds').addEventListener('change', (e) => { settings.ends = Number(e.target.value); saveSettings(); });
  el('setStones').addEventListener('change', (e) => { settings.stones = Number(e.target.value); saveSettings(); });
  el('setPreview').addEventListener('change', (e) => { settings.preview = e.target.value === 'on'; saveSettings(); syncButtons(); });
  document.querySelectorAll('[data-ladder]').forEach((button) => {
    button.addEventListener('click', () => {
      const rival = LADDER[Number(button.dataset.ladder)];
      sound.click();
      startMatch({ mode: 'campaign', opponent: rival, difficulty: rival.difficulty, ends: rival.ends });
    });
  });
  document.querySelectorAll('[data-challenge]').forEach((button) => {
    button.addEventListener('click', () => {
      sound.click();
      startChallenge(CHALLENGES[Number(button.dataset.challenge)]);
    });
  });
}

function showHelp(fromMenu = false) {
  const wasPhase = game.phase;
  if (!fromMenu) game.paused = true;
  showOverlay(`
    <h2>How to curl</h2>
    <p class="tagline">Closest stone to the button scores — every stone closer than their best counts.</p>
    <div class="helpCols">
      <span><b>Aim</b> — mouse, or A / D for a hair either way. The cross is your skip's broom.</span>
      <span><b>Curl</b> — Q / E choose in-turn or out-turn. Rotation bends the stone late, as it slows.</span>
      <span><b>Weight</b> — hold Space (or mouse), release to deliver. Guard, draw, hack and take-out weights are marked.</span>
      <span><b>Sweep</b> — hold S, Shift or the mouse while it slides: brushes hold the line and carry the stone further. Watch stamina.</span>
      <span><b>Hammer</b> — throws last each end. Score and you give it up; blank the end and you keep it.</span>
      <span><b>Free guards</b> — for the first five stones, guards in the gold zone cannot be removed.</span>
      <span><b>Hog line</b> — a stone that stops short of the far hog line without touching anything is removed.</span>
      <span><b>Preview / replay</b> — T toggles the predicted path, R replays your last delivery as a ghost.</span>
    </div>
    <p>Draw behind a guard to bury a counter, freeze onto their shot stone, or call the
    take-out and roll to cover. With hammer, two is the plan; without it, steal one.</p>
    <div class="menuGrid"><button class="primary" id="ovCloseHelp">Back to the ice</button></div>`);
  el('ovCloseHelp').addEventListener('click', () => {
    sound.click();
    game.paused = false;
    if (fromMenu || wasPhase === 'menu') showMenu(); else hideOverlay();
  });
}

function showPause() {
  if (game.phase === 'menu') return;
  game.paused = true;
  showOverlay(`
    <h2>Paused</h2>
    <p class="tagline">End ${game.end} of ${game.totalEnds} — Aurora ${game.scores[0]} · ${game.scores[1]} Ember</p>
    <div class="menuGrid">
      <button class="primary" id="ovResume">Resume</button>
      <button id="ovRestart">Restart match</button>
      <button id="ovMenu">Main menu</button>
    </div>`);
  el('ovResume').addEventListener('click', () => { sound.click(); game.paused = false; hideOverlay(); });
  el('ovRestart').addEventListener('click', () => {
    sound.click(); game.paused = false;
    startMatch({ mode: game.mode === 'campaign' ? 'campaign' : 'match',
      opponent: game.opponent, difficulty: difficultyKey(game.difficulty), ends: game.totalEnds });
  });
  el('ovMenu').addEventListener('click', () => { sound.click(); game.paused = false; showMenu(); });
}

// ------------------------------------------------------------- demo / shots
// An attract scene the menu can play: a swept draw curling toward a
// crowded house in end 3. Also used for the entry screenshots.

function setupDemo(kind = 'cover') {
  hideOverlay();
  sound.stopPad();
  game.mode = 'match';
  game.opponent = null;
  game.end = 3; game.totalEnds = 8;
  game.scores = [2, 1];
  game.endScores = [[2, 0], [0, 1]];
  game.hammer = 1;
  game.turn = 0;
  game.stonesLeft = [3, 4];
  game.thrown = 9;
  game.stones = [
    makeStone(0, SHEET.teeX - 0.35, 0.42),   // Aurora lying shot
    makeStone(0, SHEET.teeX + 0.5, 0.85),    // Aurora second counter
    makeStone(1, SHEET.teeX - 0.5, -1.35),   // Ember best, third overall
    makeStone(1, SHEET.teeX + 1.15, -0.95),
    makeStone(0, SHEET.farHogX + 1.35, 0.28), // centre guard
    makeStone(1, SHEET.farHogX + 2.5, -1.55), // corner guard
    makeStone(1, SHEET.teeX - 2.15, 1.7),
  ];
  const sliding = makeStone(0, 17.4, 0.95);
  sliding.vx = 3.1; sliding.vy = -0.22; sliding.spin = -0.75;
  sliding.moving = true; sliding.delivered = true;
  game.stones.push(sliding);
  game.slidingStone = sliding;
  game.phase = 'sliding';
  game.sweeping = 1;
  game.stamina = 0.72;
  game.demoFreeze = true;
  const trailPoints = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    trailPoints.push({ x: 1.2 + t * 16.2, y: 0.1 + Math.sin(t * 2.2) * 0.55 + t * 0.55 });
  }
  game.trails = [{ points: trailPoints, swept: true, alpha: 0.95 }];
  game.lastShot = { team: 0, path: trailPoints, plan: 'draw' };
  updateLying();
  updateScoreboard();
  setMessage('Demo: a swept draw curls around the centre guard toward the button. '
    + 'Sweeping holds the line and carries the weight.');
  el('turnLabel').textContent = 'End 3 · Aurora sweeping a draw';
  if (kind === 'endscore') {
    game.demoFreeze = true;
    game.slidingStone = null;
    game.sweeping = 0;
    game.stones = game.stones.filter((s) => s !== sliding);
    game.stonesLeft = [0, 0];
    game.scores = [4, 1];
    game.endScores = [[2, 0], [0, 1], [2, 0]];
    game.phase = 'endover';
    updateScoreboard();
    showBanner('AURORA SCORES 2', 60);
    setMessage('End 3 complete: two Aurora stones count, Ember takes the hammer.');
    el('turnLabel').textContent = 'End 3 complete · Aurora 4 — 1 Ember';
  }
}

function applyShotMode() {
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  if (shot === 'cover' || shot === 'play') setupDemo('cover');
  else if (shot === 'endscore' || shot === 'end') setupDemo('endscore');
  else if (shot === 'challenge') {
    startChallenge(CHALLENGES[5]);
    game.aimAngle = 0.065; game.curl = -0.75;
    refreshPreview(true);
  } else if (shot === 'menu' || shot === 'start') {
    setupDemo('cover');
    game.demoFreeze = true;
    showMenu();
  }
  return true;
}

// ---------------------------------------------------------------- scoreboard

function updateScoreboard() {
  const hammerBadge = (team) => game.hammer === team
    ? '<span class="hammerBadge">HAMMER</span>' : '';
  let head = '<th>End</th>', aurora = '', ember = '';
  for (let i = 0; i < game.totalEnds; i++) {
    head += `<th>${i + 1}</th>`;
    const pair = game.endScores[i];
    aurora += `<td>${pair ? pair[0] : (i + 1 === game.end ? '•' : '·')}</td>`;
    ember += `<td>${pair ? pair[1] : (i + 1 === game.end ? '•' : '·')}</td>`;
  }
  el('scoreboard').innerHTML = `<table><tr>${head}<th>Total</th></tr>`
    + `<tr><td class="teamName"><span class="dotAurora"></span>Aurora${hammerBadge(0)}</td>${aurora}`
    + `<td class="total">${game.scores[0]}</td></tr>`
    + `<tr><td class="teamName"><span class="dotEmber"></span>Ember${hammerBadge(1)}</td>${ember}`
    + `<td class="total">${game.scores[1]}</td></tr></table>`;
}

function updateTurnLabel() {
  if (game.demoFreeze) return;
  let text;
  if (game.mode === 'challenge') {
    text = `Challenge · ${game.challenge.title}`;
  } else if (game.phase === 'aim') {
    text = `End ${game.end} · Aurora to throw${game.hammer === 0 ? ' (hammer)' : ''}`;
  } else if (game.phase === 'ai') {
    text = `End ${game.end} · Ember to throw${game.hammer === 1 ? ' (hammer)' : ''}`;
  } else if (game.phase === 'sliding' && game.slidingStone) {
    text = `End ${game.end} · ${TEAMS[game.slidingStone.team].name} stone sliding`;
  } else {
    text = `End ${game.end} of ${game.totalEnds} · Aurora ${game.scores[0]} — ${game.scores[1]} Ember`;
  }
  el('turnLabel').textContent = text;
}

// -------------------------------------------------------------------- input

function refreshPreview(force = false) {
  if (!settings.preview || game.phase !== 'aim' || game.turn !== 0) {
    game.previewPath = null;
    return;
  }
  const now = performance.now();
  if (!force && now - game.previewAt < 70) return;
  game.previewAt = now;
  const speed = game.charging
    ? speedForPower(Math.max(0.04, game.power))
    : drawSpeed(SHEET.teeX - SHEET.hackX);
  const result = simulateShot(game.stones,
    { team: 0, angle: game.aimAngle, speed, spin: game.curl });
  game.previewPath = result.path;
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * VIEW.width,
    y: (event.clientY - rect.top) / rect.height * VIEW.height,
  };
}

canvas.addEventListener('pointermove', (event) => {
  if (game.phase !== 'aim' || game.turn !== 0 || game.paused) return;
  const point = canvasPoint(event);
  const world = screenToWorld(point.x, point.y);
  if (world.x > SHEET.hackX + 1) {
    game.aimAngle = clamp(Math.atan2(world.y, world.x - SHEET.hackX), -0.17, 0.17);
    refreshPreview();
  }
});

let pointerHeld = false;
canvas.addEventListener('pointerdown', (event) => {
  sound.ensure();
  pointerHeld = true;
  if (game.demoFreeze) { game.demoFreeze = false; showMenu(); return; }
  if (game.phase === 'aim' && game.turn === 0 && !game.paused) {
    game.charging = true;
    game.power = 0;
  }
});
window.addEventListener('pointerup', () => {
  pointerHeld = false;
  if (game.charging && game.phase === 'aim' && game.turn === 0) playerDeliver();
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown'].includes(key)) event.preventDefault();
  if (event.repeat) { keys.add(key); return; }
  keys.add(key);
  sound.ensure();
  if (key === 'q' && game.phase === 'aim') { game.curl = clamp(game.curl - 0.25, -1, 1); refreshPreview(true); }
  if (key === 'e' && game.phase === 'aim') { game.curl = clamp(game.curl + 0.25, -1, 1); refreshPreview(true); }
  if (key === ' ' && game.phase === 'aim' && game.turn === 0 && !game.paused) {
    game.charging = true; game.power = 0;
  }
  if (key === 't') { settings.preview = !settings.preview; saveSettings(); syncButtons(); refreshPreview(true); }
  if (key === 'r') startReplay();
  if (key === 'm') toggleSound();
  if (key === 'h') showHelp(game.phase === 'menu');
  if (key === 'p' || key === 'escape') {
    if (game.paused) { game.paused = false; hideOverlay(); } else showPause();
  }
});
window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key);
  if (key === ' ' && game.charging && game.phase === 'aim' && game.turn === 0) playerDeliver();
});

function startReplay() {
  if (!game.lastShot || game.phase === 'sliding') return;
  replay = { points: game.lastShot.path, team: game.lastShot.team, t: 0 };
  setMessage('Replaying the last delivery — watch where the curl took it.');
}

function toggleSound() {
  settings.sound = !settings.sound;
  sound.setEnabled(settings.sound);
  saveSettings();
  syncButtons();
  if (settings.sound) sound.click();
}

function syncButtons() {
  el('btnSound').textContent = settings.sound ? 'Sound on' : 'Sound off';
  el('btnPreview').textContent = settings.preview ? 'Preview: on' : 'Preview: off';
}

el('btnMenu').addEventListener('click', () => { sound.click(); game.demoFreeze = false; showMenu(); });
el('btnHelp').addEventListener('click', () => { sound.click(); showHelp(game.phase === 'menu'); });
el('btnSound').addEventListener('click', toggleSound);
el('btnPause').addEventListener('click', () => {
  sound.click();
  if (game.paused) { game.paused = false; hideOverlay(); } else showPause();
});
el('btnPreview').addEventListener('click', () => {
  settings.preview = !settings.preview; saveSettings(); syncButtons(); refreshPreview(true);
});
el('btnReplay').addEventListener('click', startReplay);
let sweepButtonHeld = false;
el('btnSweep').addEventListener('pointerdown', () => { sweepButtonHeld = true; });
window.addEventListener('pointerup', () => { sweepButtonHeld = false; });

// --------------------------------------------------------------------- loop

function spawnIceSpray(x, y, count, color = 'rgba(255,255,255,0.95)') {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 18 + Math.random() * 70;
    game.particles.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 22,
      r: 1 + Math.random() * 2.4, life: 0.55 + Math.random() * 0.5, color,
    });
  }
}

function updateParticles(dt) {
  for (const particle of game.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 130 * dt;
    particle.life -= dt * 1.5;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

function playerWantsSweep() {
  return keys.has('s') || keys.has('shift') || pointerHeld || sweepButtonHeld;
}

function updateSliding(dt, now) {
  const stone = game.slidingStone;
  if (!stone) return;
  let sweep = 0;
  if (stone.team === 0) {
    if (playerWantsSweep() && game.stamina > 0.01) {
      sweep = 1;
      game.stamina = Math.max(0, game.stamina - dt * 0.30);
    } else {
      game.stamina = Math.min(1, game.stamina + dt * 0.07);
    }
  } else if (game.aiShot && aiWantsSweep(game.aiShot, stone, game.difficulty)) {
    sweep = 0.9;
    game.stamina = Math.max(0.15, game.stamina - dt * 0.22);
  }
  game.sweeping = sweep;
  const events = stepStones(game.stones, dt, sweep, stone.id);
  for (const event of events) {
    if (event.type === 'hit') {
      sound.clack(event.strength);
      const p = worldToScreen(event.b.x, event.b.y);
      spawnIceSpray(p.x, p.y, 8 + Math.round(event.strength * 16));
      if (event.strength > 0.35) showBanner('TAKE-OUT!', 1.1);
    }
  }
  const last = game.currentTrail.points[game.currentTrail.points.length - 1];
  if (Math.hypot(stone.x - last.x, stone.y - last.y) > 0.22) {
    game.currentTrail.points.push({ x: stone.x, y: stone.y });
  }
  if (sweep > 0) {
    game.currentTrail.swept = true;
    if (now - game.sweepSoundAt > 270) {
      game.sweepSoundAt = now;
      sound.swish(0.8);
      const p = worldToScreen(stone.x, stone.y);
      spawnIceSpray(p.x + 26, p.y, 5, 'rgba(190,230,255,0.9)');
    }
  }
  sound.setSlide(Math.hypot(stone.vx, stone.vy), sweep > 0);
  updateLying();
  if (!anyMoving(game.stones)) finishShot();
}

function updateMeters() {
  const curlPct = (game.curl + 1) / 2 * 100;
  el('curlNeedle').style.left = `calc(${curlPct}% - 3px)`;
  el('curlValue').textContent = game.curl > 0.05
    ? `out-turn ${Math.round(game.curl * 100)}%`
    : game.curl < -0.05 ? `in-turn ${Math.round(-game.curl * 100)}%` : 'straight';
  const shownPower = game.charging ? game.power
    : powerForSpeed(drawSpeed(SHEET.teeX - SHEET.hackX));
  el('powerFill').style.width = `${clamp(shownPower, 0, 1) * 100}%`;
  el('powerValue').textContent = game.charging
    ? `${shotNameFor(game.power)} · ${Math.round(game.power * 100)}%`
    : 'hold Space to charge';
  el('sweepFill').style.width = `${game.stamina * 100}%`;
  el('sweepValue').textContent = game.sweeping > 0 ? 'SWEEPING!'
    : game.stamina > 0.6 ? 'ready' : game.stamina > 0.25 ? 'tiring' : 'spent';
  el('btnSweep').classList.toggle('held', game.sweeping > 0);
}

let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (bannerUntil && now > bannerUntil) {
    el('banner').classList.add('hidden');
    bannerUntil = 0;
  }
  if (!game.paused) {
    if (game.phase === 'aim' && game.turn === 0) {
      if (keys.has('a') || keys.has('arrowleft')) game.aimAngle = clamp(game.aimAngle - dt * 0.035, -0.17, 0.17);
      if (keys.has('d') || keys.has('arrowright')) game.aimAngle = clamp(game.aimAngle + dt * 0.035, -0.17, 0.17);
      if (game.charging) {
        game.power = Math.min(1, game.power + dt / 1.55);
        refreshPreview();
      } else if (!game.previewPath) refreshPreview();
    }
    if (game.phase === 'ai') {
      game.aiTimer -= dt;
      if (game.aiTimer <= 0 && game.aiShot) {
        setMessage(`${opponentName()} ${game.aiShot.label}.`);
        deliver(1, game.aiShot);
      }
    }
    if (game.phase === 'sliding' && !game.demoFreeze) updateSliding(dt, now);
    if (game.demoFreeze && game.slidingStone) {
      const p = worldToScreen(game.slidingStone.x, game.slidingStone.y);
      if (Math.random() < 0.35) spawnIceSpray(p.x + 28, p.y, 2, 'rgba(190,230,255,0.9)');
    }
    if (replay) {
      replay.t += dt / 2.6;
      const points = replay.points;
      const index = Math.min(points.length - 1, Math.floor(replay.t * points.length));
      game.replayGhost = { x: points[index].x, y: points[index].y, team: replay.team };
      if (replay.t >= 1) { replay = null; game.replayGhost = null; }
    }
    updateParticles(dt);
  }
  updateTurnLabel();
  updateMeters();
  drawScene(ctx, game, now);
}

// --------------------------------------------------------------------- boot

sound.setEnabled(settings.sound);
syncButtons();
if (!applyShotMode()) {
  setupDemo('cover');
  showMenu();
}
updateScoreboard();
requestAnimationFrame(frame);
