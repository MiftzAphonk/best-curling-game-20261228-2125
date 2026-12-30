// main.js — game flow and input: modes (quick match, Aurora Ladder,
// shot challenges, mixed doubles, hotseat, practice drills), delivery
// by mouse/keyboard/touch, sweeping, AI turns, end scoring with hammer
// and extra ends, replay, house zoom and the live HUD.
'use strict';

const canvas = document.getElementById('sheet');
const ctx = canvas.getContext('2d');

const G = {
  state: 'menu', mode: 'quick', modeLabel: 'Quick Match · 8 ends',
  stones: [], liveStone: null, turn: 0, hammer: 0, thrown: 0,
  stonesLeft: [8, 8], stonesPerEnd: 8,
  score: [0, 0], endScores: [], end: 1, endsTotal: 8,
  names: ['YOU', 'RIVAL'], difficulty: 1, rink: null, ladderIndex: -1,
  aimAngle: 0.004, weight: 0.42, curl: 1, charging: false, chargeDir: 1,
  sweeping: false, previewOn: true, zoom: false, paused: false,
  colorblind: false, reducedMotion: false,
  cameraX: 19, time: 0, frozen: false, seed: 20261231,
  ice: iceForEnd(1, null),
  commentary: 'Welcome to the sheet. Pick a mode and throw your first stone.',
  stats: { draws: 0, drawsMade: 0, takeouts: 0, takeoutsMade: 0,
           guards: 0, guardsMade: 0, sweepSeconds: 0, bestShot: '' },
  replayFrames: [], replayAt: -1, challenge: null, drillShots: 0,
  aiTimer: 0, humanTeams: [true, false],
};
window.G = G;

function onStoneContact(a, b, strength) { RinkAudio.contact(Math.min(1, strength / 2)); }

function showPanel(id) {
  for (const p of document.querySelectorAll('.panel')) p.classList.add('hidden');
  if (id) document.getElementById(id).classList.remove('hidden');
}

function startMatch(mode, opts = {}) {
  G.mode = mode;
  G.endsTotal = opts.ends || Number(document.getElementById('opt-ends').value);
  G.difficulty = opts.difficulty ?? Number(document.getElementById('opt-diff').value);
  G.rink = opts.rink || null;
  G.ladderIndex = opts.ladderIndex ?? -1;
  G.names = opts.names || ['YOU', mode === 'hotseat' ? 'PLAYER 2' : 'RIVAL'];
  G.humanTeams = mode === 'hotseat' ? [true, true] : [true, false];
  G.stonesPerEnd = mode === 'doubles' ? 6 : 8;
  G.score = [0, 0]; G.endScores = []; G.end = 1; G.hammer = 1;
  G.modeLabel = opts.label || `${mode[0].toUpperCase() + mode.slice(1)} · ${G.endsTotal} ends`;
  G.stats = { draws: 0, drawsMade: 0, takeouts: 0, takeoutsMade: 0,
              guards: 0, guardsMade: 0, sweepSeconds: 0, bestShot: '' };
  showPanel(null);
  startEnd();
}

function startEnd() {
  G.stones = []; G.thrown = 0; G.liveStone = null;
  G.stonesLeft = [G.stonesPerEnd, G.stonesPerEnd];
  G.ice = iceForEnd(G.end, G.rink);
  G.turn = 1 - G.hammer;                       // hammer throws last
  if (G.mode === 'doubles') {                  // pre-placed stones
    const guard = makeStone(1 - G.hammer, 35.0, 0.1); guard.guard = true;
    guard.guardX = guard.x; guard.guardY = guard.y;
    const house = makeStone(G.hammer, 38.9, -0.55);
    G.stones.push(guard, house);
    G.stonesLeft = [5, 5]; G.thrown = 2;
  }
  G.state = 'aim'; G.cameraX = 19; G.zoom = false;
  G.commentary = `End ${G.end}. ${G.names[G.hammer]} has the hammer. ` +
    `${G.names[G.turn]} to throw first — ice is ${G.ice.label}.`;
  maybeAiTurn();
}

function deliver(angle, speed, curl) {
  const stone = makeStone(G.turn, SHEET.hackX, 0);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.curl = curl; stone.delivered = true;
  stone.weightFraction = Math.pow(Math.max(0,
    (speed - PHYSICS.minWeight) / (PHYSICS.maxWeight - PHYSICS.minWeight)), 1 / 1.6);
  G.stones.push(stone);
  G.liveStone = stone;
  G.stonesLeft[G.turn]--;
  G.thrown++;
  G.state = 'sliding';
  G.replayFrames = [];
  RinkAudio.ensure();
}

function finishStone() {
  const delivered = G.liveStone;
  const before = scoreEnd(G.stones);
  const result = applyRestRules(G.stones, delivered, G.thrown);
  G.stones = result.stones;
  G.liveStone = null; G.sweeping = false;
  RinkAudio.setRumble(0, false);
  recordShotStats(delivered, result);
  const after = scoreEnd(G.stones);
  G.commentary = describeResult(delivered, before, after, result.notes);
  if (G.mode === 'challenge') return finishChallenge();
  if (G.mode === 'practice') return finishDrillShot();
  if (G.stonesLeft[0] === 0 && G.stonesLeft[1] === 0) return finishEnd();
  G.turn = 1 - G.turn;
  G.state = 'aim'; G.cameraX = 19;
  maybeAiTurn();
}

function describeResult(stone, before, after, notes) {
  if (notes.length) return `${notes[0][0].toUpperCase() + notes[0].slice(1)}. ` +
    (notes.includes('hogged — removed') ? commentaryFor('hog') : '');
  const who = G.names[stone.team];
  if (after.team === stone.team && after.points > 0)
    return `${who} sits ${after.points} — shot rock at ` +
      `${Math.min(...G.stones.filter(s => s.team === stone.team).map(distToButton)).toFixed(2)} m from the button.`;
  if (after.team === 1 - stone.team)
    return `${G.names[after.team]} still counts ${after.points}. The pressure stays on.`;
  return 'House is empty. Next stone sets the terms.';
}

function recordShotStats(stone, result) {
  if (stone.team !== 0 || G.mode === 'hotseat') return;
  const w = stone.weightFraction ?? 0.4;
  const kept = result.stones.includes(stone);
  if (w < 0.32) { G.stats.guards++; if (kept && inFreeGuardZone(stone)) G.stats.guardsMade++; }
  else if (w < 0.62) { G.stats.draws++; if (kept && inHouse(stone)) G.stats.drawsMade++; }
  else { G.stats.takeouts++;
         if (result.removed.some(s => s.team === 1)) G.stats.takeoutsMade++; }
  if (kept && inHouse(stone) && distToButton(stone) < 0.35)
    G.stats.bestShot = `button draw, end ${G.end}`;
}

function finishEnd() {
  const { team, points } = scoreEnd(G.stones);
  if (team >= 0) G.score[team] += points;
  G.endScores.push([team === 0 ? points : 0, team === 1 ? points : 0]);
  const blank = team < 0;
  const steal = team >= 0 && team !== G.hammer;
  if (!blank) G.hammer = 1 - team;             // scorer gives up hammer
  RinkAudio.chime(team === 0);
  G.commentary = blank ? commentaryFor('blank')
    : steal ? commentaryFor('steal')
    : points >= 3 ? commentaryFor('big')
    : `${G.names[team]} scores ${points}.`;
  const matchOver = G.end >= G.endsTotal && G.score[0] !== G.score[1];
  const tied = G.end >= G.endsTotal && G.score[0] === G.score[1];
  document.getElementById('end-title').textContent = matchOver
    ? (G.score[0] > G.score[1] ? '🏆 You win the match!' : `${G.names[1]} wins the match`)
    : tied ? 'Tied — extra end!' : `End ${G.end} scored`;
  document.getElementById('end-detail').textContent =
    `${G.commentary} Score: ${G.names[0]} ${G.score[0]} — ${G.score[1]} ${G.names[1]}.` +
    (matchOver && G.ladderIndex >= 0 && G.score[0] > G.score[1]
      ? ' Ladder rung cleared!' : '');
  document.getElementById('end-table').innerHTML =
    '<table><tr><th>End</th>' + G.endScores.map((_, i) => `<th>${i + 1}</th>`).join('') +
    `<th>Total</th></tr><tr><td>${G.names[0]}</td>` +
    G.endScores.map(s => `<td>${s[0]}</td>`).join('') + `<td><b>${G.score[0]}</b></td></tr>` +
    `<tr><td>${G.names[1]}</td>` + G.endScores.map(s => `<td>${s[1]}</td>`).join('') +
    `<td><b>${G.score[1]}</b></td></tr></table>`;
  document.getElementById('btn-next-end').textContent =
    matchOver ? 'Back to menu' : tied ? 'Play the extra end →' : 'Next end →';
  if (matchOver && G.ladderIndex >= 0 && G.score[0] > G.score[1])
    saveLadderWin(G.ladderIndex);
  G.state = 'end';
  G.matchOver = matchOver;
  if (tied) G.endsTotal++;
  showPanel('panel-end');
}

function maybeAiTurn() {
  if (G.state === 'aim' && !G.humanTeams[G.turn]) G.aiTimer = 0.9;
}

function aiThrow() {
  const plan = planAiShot(G);
  G.commentary = `${G.names[G.turn]} calls: ${plan.plan}.`;
  deliver(plan.angle, plan.speed, plan.curl);
}

// ---- Challenges & practice -------------------------------------------
function startChallenge(index) {
  const c = CHALLENGES[index];
  G.mode = 'challenge'; G.challenge = c; G.modeLabel = 'Shot Challenge';
  G.names = ['YOU', 'THEM']; G.humanTeams = [true, false];
  G.stones = c.stones.map(([team, x, y]) => {
    const s = makeStone(team, x, y);
    s.guard = inFreeGuardZone(s); s.guardX = x; s.guardY = y;
    return s;
  });
  G.turn = 0; G.thrown = 6; G.stonesLeft = [1, 0];
  G.end = 1; G.endsTotal = 1; G.score = [0, 0]; G.hammer = 0;
  G.ice = iceForEnd(3, null);
  G.commentary = `${c.title} — ${c.brief}`;
  G.state = 'aim'; G.cameraX = 19;
  showPanel(null);
}
function finishChallenge() {
  const ok = G.challenge.check(G);
  RinkAudio.chime(ok);
  G.commentary = ok ? `✅ Solved! ${G.challenge.title} — beautifully played.`
                    : `❌ Not quite. ${G.challenge.brief} Try it again from the menu.`;
  G.state = 'menu';
  setTimeout(() => { buildChallengeList(); showPanel('panel-challenge'); }, 2600);
}
function startPractice() {
  G.mode = 'practice'; G.modeLabel = 'Practice Ice · button draws';
  G.names = ['YOU', '—']; G.humanTeams = [true, false];
  G.stones = []; G.turn = 0; G.thrown = 6; G.stonesLeft = [5, 0];
  G.drillShots = 0; G.end = 1; G.endsTotal = 1; G.score = [0, 0]; G.hammer = 0;
  G.ice = iceForEnd(2, null);
  G.commentary = 'Practice: five draws. Finish inside the 4-foot ring.';
  G.state = 'aim'; G.cameraX = 19;
  showPanel(null);
}
function finishDrillShot() {
  G.drillShots++;
  const inside = G.stones.filter(s => distToButton(s) < 0.61).length;
  G.commentary = `Draw ${G.drillShots} of 5 — ${inside} inside the 4-foot so far.`;
  if (G.drillShots >= 5) {
    G.commentary = `Drill done: ${inside}/5 inside the 4-foot. ` +
      (inside >= 4 ? 'Championship touch.' : 'Again — weight is a feel.');
    G.state = 'menu';
    setTimeout(() => showPanel('panel-menu'), 3000);
  } else { G.state = 'aim'; G.cameraX = 19; }
}

// ---- Input -------------------------------------------------------------
function canvasPos(evt) {
  const r = canvas.getBoundingClientRect();
  return [(evt.clientX - r.left) * 1280 / r.width,
          (evt.clientY - r.top) * 620 / r.height];
}
canvas.addEventListener('pointermove', evt => {
  if (G.state !== 'aim' || !G.humanTeams[G.turn]) return;
  const [, py] = canvasPos(evt);
  G.aimAngle = Math.max(-0.055, Math.min(0.055, (py - VIEW.cy) / 5200));
});
canvas.addEventListener('pointerdown', evt => {
  RinkAudio.ensure();
  if (G.state === 'aim' && G.humanTeams[G.turn]) {
    G.charging = true; G.chargeDir = 1; G.weight = 0.05;
  } else if (G.state === 'sliding' && G.liveStone && G.humanTeams[G.liveStone.team]) {
    G.sweeping = true;
  }
  evt.preventDefault();
});
window.addEventListener('pointerup', () => {
  if (G.charging && G.state === 'aim') {
    G.charging = false;
    deliver(G.aimAngle, weightToSpeed(G.weight), G.curl);
  }
  G.sweeping = false;
});
window.addEventListener('keydown', evt => {
  const k = evt.key.toLowerCase();
  if (k === 'q') G.curl = 1;
  else if (k === 'e') G.curl = -1;
  else if (k === 'a') G.aimAngle -= 0.0016;
  else if (k === 'd') G.aimAngle += 0.0016;
  else if (k === 't') G.previewOn = !G.previewOn;
  else if (k === 'z') G.zoom = !G.zoom;
  else if (k === 'p') G.paused = !G.paused;
  else if (k === 'm') toggleSound();
  else if (k === 'h') showPanel('panel-help');
  else if (k === 'r') startReplay();
  else if (k === ' ' && !evt.repeat) {
    RinkAudio.ensure();
    if (G.state === 'aim' && G.humanTeams[G.turn]) {
      G.charging = true; G.chargeDir = 1; G.weight = 0.05;
    } else if (G.state === 'sliding') G.sweeping = true;
    evt.preventDefault();
  }
});
window.addEventListener('keyup', evt => {
  if (evt.key === ' ') {
    if (G.charging && G.state === 'aim') {
      G.charging = false;
      deliver(G.aimAngle, weightToSpeed(G.weight), G.curl);
    }
    G.sweeping = false;
  }
});

function startReplay() {
  if (G.replayFrames.length > 5 && G.state !== 'sliding') {
    G.replayAt = 0; G.commentary = 'Replay — last delivery, slow motion.';
  }
}
function toggleSound() {
  const muted = RinkAudio.toggleMute();
  document.getElementById('btn-sound').textContent = muted ? '✕' : '♪';
}

// ---- Menu wiring -------------------------------------------------------
function buildLadderList() {
  const done = loadLadderProgress();
  document.getElementById('ladder-list').innerHTML = LADDER.map((r, i) =>
    `<button class="rung" data-rung="${i}"><span><b>${i + 1}. ${r.name}</b>` +
    `<span>${r.club} · ${AI_LEVELS[r.difficulty].name} · ${r.note}</span></span>` +
    `<span class="badge">${done.includes(i) ? '✓ beaten' : '▶ play'}</span></button>`).join('');
  for (const el of document.querySelectorAll('[data-rung]'))
    el.addEventListener('click', () => {
      const i = Number(el.dataset.rung), r = LADDER[i];
      startMatch('ladder', { ends: 6, difficulty: r.difficulty, rink: r.rink,
        ladderIndex: i, names: ['YOU', r.name.split(' ')[0].toUpperCase()],
        label: `Aurora Ladder · rung ${i + 1} · ${r.club}` });
    });
}
function buildChallengeList() {
  document.getElementById('challenge-list').innerHTML = CHALLENGES.map((c, i) =>
    `<button class="rung" data-challenge="${i}"><span><b>${c.title}</b>` +
    `<span>${c.brief}</span></span><span class="badge">▶ throw</span></button>`).join('');
  for (const el of document.querySelectorAll('[data-challenge]'))
    el.addEventListener('click', () => startChallenge(Number(el.dataset.challenge)));
}
for (const el of document.querySelectorAll('[data-mode]'))
  el.addEventListener('click', () => {
    const mode = el.dataset.mode;
    G.colorblind = document.getElementById('opt-colorblind').checked;
    G.reducedMotion = document.getElementById('opt-motion').checked;
    if (mode === 'ladder') { buildLadderList(); showPanel('panel-ladder'); }
    else if (mode === 'challenge') { buildChallengeList(); showPanel('panel-challenge'); }
    else if (mode === 'practice') startPractice();
    else startMatch(mode, { label: mode === 'doubles'
      ? 'Mixed Doubles · 6 stones' : mode === 'hotseat'
      ? 'Hotseat · two humans' : `Quick Match · ${document.getElementById('opt-ends').value} ends` });
  });
for (const el of document.querySelectorAll('[data-back]'))
  el.addEventListener('click', () => showPanel('panel-menu'));
document.getElementById('btn-next-end').addEventListener('click', () => {
  if (G.matchOver) { showPanel('panel-menu'); G.state = 'menu'; return; }
  G.end++; showPanel(null); startEnd();
});
document.getElementById('btn-menu').addEventListener('click', () => showPanel('panel-menu'));
document.getElementById('btn-help').addEventListener('click', () => showPanel('panel-help'));
document.getElementById('btn-sound').addEventListener('click', toggleSound);
document.getElementById('btn-preview').addEventListener('click', () => G.previewOn = !G.previewOn);
document.getElementById('btn-replay').addEventListener('click', startReplay);
document.getElementById('btn-zoom').addEventListener('click', () => G.zoom = !G.zoom);
document.getElementById('btn-concede').addEventListener('click', () => {
  if (G.state === 'menu') return;
  G.score[1] = Math.max(G.score[1], G.score[0] + 1);
  G.end = G.endsTotal; finishEnd();
});

// ---- Main loop -----------------------------------------------------------
let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  if (!G.paused) {
    G.time += dt;
    if (G.charging) {
      G.weight += G.chargeDir * dt * 0.85;
      if (G.weight >= 1) { G.weight = 1; G.chargeDir = -1; }
      if (G.weight <= 0.03) { G.weight = 0.03; G.chargeDir = 1; }
    }
    if (G.aiTimer > 0 && !G.frozen) { G.aiTimer -= dt; if (G.aiTimer <= 0) aiThrow(); }
    if (G.state === 'sliding' && !G.frozen) stepSliding(dt);
    if (G.replayAt >= 0) stepReplay(dt);
  }
  drawScene(ctx, G);
  updateHud(G);
  requestAnimationFrame(frame);
}

function stepSliding(dt) {
  const sub = 4, sdt = dt / sub;
  let moving = true;
  for (let i = 0; i < sub; i++) {
    const aiSweep = G.liveStone && !G.humanTeams[G.liveStone.team] &&
                    stoneSpeed(G.liveStone) < 1.35;
    const sweeping = (G.sweeping || aiSweep) && G.liveStone;
    if (sweeping) G.stats.sweepSeconds += sdt;
    moving = stepPhysics(G.stones, sdt, G.ice, sweeping ? G.liveStone.id : -1);
    if (!moving) break;
  }
  if (G.liveStone) {
    G.cameraX += (Math.max(0, Math.min(19, G.liveStone.x - 5)) - G.cameraX) * 0.06;
    RinkAudio.setRumble(stoneSpeed(G.liveStone), G.sweeping);
    G.replayFrames.push(G.stones.map(s => ({ id: s.id, team: s.team, x: s.x, y: s.y, spin: s.spin })));
    if (G.replayFrames.length > 900) G.replayFrames.shift();
  }
  if (!moving) finishStone();
}

function stepReplay(dt) {
  G.replayAt += dt * 22;                       // slow motion
  const frameData = G.replayFrames[Math.floor(G.replayAt)];
  if (!frameData) { G.replayAt = -1; return; }
  for (const rec of frameData) {
    const s = G.stones.find(st => st.id === rec.id);
    if (s) { s.x = rec.x; s.y = rec.y; s.spin = rec.spin; }
  }
}

// ---- Staged scenes for screenshots (?shot=cover|menu|zoom|ladder) -----
function stageStones(list) {
  G.stones = list.map(([team, x, y, guard]) => {
    const s = makeStone(team, x, y);
    s.guard = !!guard; s.guardX = x; s.guardY = y; s.spin = x * 0.7;
    return s;
  });
  return G.stones;
}
function stageShot(name) {
  G.frozen = true;
  G.score = [4, 3]; G.endScores = [[0,1],[2,0],[0,2],[1,0],[1,0]]; G.end = 6; G.endsTotal = 8; G.hammer = 0;
  G.names = ['YOU', 'AURORA']; G.modeLabel = 'Aurora Ladder · rung 6 · Yellowknife Polar CC';
  G.stonesLeft = [2, 3]; G.ice = iceForEnd(6, LADDER[5].rink);
  if (name === 'cover') {
    const stones = stageStones([
      [0, 38.15, 0.28], [1, 38.75, -0.42], [0, 39.25, 0.85], [1, 37.55, -0.95],
      [0, 35.1, 0.12, true], [1, 34.2, -0.75, true], [1, 39.6, 1.25],
    ]);
    const live = makeStone(0, 36.35, -0.18);
    live.spin = 2.4; live.delivered = true;
    for (let i = 0; i <= 26; i++)
      live.trail.push({ x: 33.4 + i * 0.115, y: -0.52 + i * 0.013 });
    stones.push(live);
    G.liveStone = live; G.sweeping = true; G.state = 'sliding';
    G.cameraX = 19; G.weight = 0.46;
    G.commentary = 'Sweeping hard — holding the line, carrying the stone to the button…';
    showPanel(null);
  } else if (name === 'zoom') {
    stageStones([[0, 38.28, 0.16], [1, 38.72, -0.38], [0, 37.9, -0.72],
                 [0, 39.05, 0.66], [1, 37.45, 0.95], [1, 35.2, 0.1, true]]);
    G.state = 'aim'; G.zoom = true; G.cameraX = 17; G.weight = 0.38;
    G.commentary = 'House zoom: you count two, hammer in hand, two stones to protect it.';
    showPanel(null);
  } else if (name === 'ladder') {
    stageStones([[0, 38.2, 0.3], [1, 38.8, -0.5], [0, 35.2, 0.1, true]]);
    buildLadderList(); showPanel('panel-ladder');
  } else {
    stageStones([[0, 38.2, 0.3], [1, 38.8, -0.5], [0, 35.2, 0.1, true],
                 [1, 37.6, 1.0], [0, 39.3, -0.9]]);
    showPanel('panel-menu');
  }
}

const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageShot(shotParam);
else stageShot('menu');
requestAnimationFrame(frame);
