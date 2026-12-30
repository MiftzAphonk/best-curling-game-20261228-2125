// render.js — drawing the sheet from above: aurora sky over the rink,
// pebbled ice, hog/tee/back lines, the house rings, granite stones with
// coloured handles, brush trails, trajectory preview and house zoom.
// The camera window follows the delivered stone, then settles on the
// house, so the scoring area is always large and readable.
'use strict';

const VIEW = { widthM: 24, scale: 62, cx: 640, cy: 322 };

function viewScale(game) { return game.zoom ? 78 : VIEW.scale; }
function toPx(game, x, y) {
  const scale = viewScale(game);
  const camX = game.cameraX + (game.zoom ? 9.2 : 0);
  return [VIEW.cx + (x - camX - VIEW.widthM / 2) * scale,
          VIEW.cy + y * scale];
}

function drawScene(ctx, game) {
  drawAuroraSky(ctx, game);
  drawSheet(ctx, game);
  if (game.state === 'aim' && game.previewOn) drawTrajectoryPreview(ctx, game);
  drawBrushTrails(ctx, game);
  drawStones(ctx, game);
  if (game.state === 'aim') drawAimLine(ctx, game);
  drawEndScoreStrip(ctx, game);
  drawSheetLabels(ctx, game);
}

function drawAuroraSky(ctx, game) {
  const sky = ctx.createLinearGradient(0, 0, 0, 620);
  sky.addColorStop(0, '#071a30'); sky.addColorStop(0.32, '#0d3355');
  sky.addColorStop(0.34, '#b9dcee'); sky.addColorStop(1, '#8fc3dd');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 1280, 620);
  // Stars and aurora curtains over the rink roofline.
  const rng = mulberry32(42);
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 130; i++) ctx.fillRect(rng() * 1280, rng() * 150, 1.6, 1.6);
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= 1280; x += 16) {
      const y = 34 + band * 26 + Math.sin(x / 190 + band * 1.7 + game.time * 0.12) * 20;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.lineTo(1280, 0); ctx.lineTo(0, 0); ctx.closePath();
    ctx.fillStyle = ['rgba(64,255,170,.20)', 'rgba(64,200,255,.16)', 'rgba(170,110,255,.13)'][band];
    ctx.fill();
  }
  ctx.fillStyle = '#0a2742';                       // mountain silhouette
  ctx.beginPath(); ctx.moveTo(0, 196);
  for (let x = 0; x <= 1280; x += 80)
    ctx.lineTo(x, 168 - Math.abs(Math.sin(x / 130)) * 46);
  ctx.lineTo(1280, 196); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8f6fd'; ctx.font = '700 15px system-ui';
  ctx.fillText('AURORA SHEET CHAMPIONSHIP', 26, 126);
  ctx.fillStyle = '#9fd8f2'; ctx.font = '13px system-ui';
  ctx.fillText(game.modeLabel || 'Quick Match · 8 ends', 26, 144);
}

function drawSheet(ctx, game) {
  const scale = viewScale(game);
  const [x0, yTop] = toPx(game, game.cameraX, -SHEET.width / 2);
  const [x1, yBot] = toPx(game, game.cameraX + VIEW.widthM + 12, SHEET.width / 2);
  const ice = ctx.createLinearGradient(0, yTop, 0, yBot);
  ice.addColorStop(0, '#f4fbff'); ice.addColorStop(0.5, '#dceffb'); ice.addColorStop(1, '#c3e2f4');
  ctx.fillStyle = ice;
  roundRect(ctx, 18, yTop - 26, 1244, (yBot - yTop) + 52, 22); ctx.fill();
  ctx.strokeStyle = '#5b93b8'; ctx.lineWidth = 3; ctx.stroke();
  // Pebbled ice texture.
  const rng = mulberry32(7);
  ctx.fillStyle = 'rgba(120,180,215,.35)';
  for (let i = 0; i < 700; i++)
    ctx.fillRect(24 + rng() * 1232, yTop - 18 + rng() * (yBot - yTop + 36), 2, 2);
  // Free-guard zone shading between far hog line and house.
  const [fg0] = toPx(game, SHEET.hogFarX, 0);
  const [fg1] = toPx(game, SHEET.houseX - SHEET.houseR, 0);
  ctx.fillStyle = 'rgba(245,185,63,.13)';
  ctx.fillRect(fg0, yTop, fg1 - fg0, yBot - yTop);
  drawHouse(ctx, game);
  // Lines: hog lines red, tee and back lines blue, centre line dashed.
  const line = (x, colour, width, dash) => {
    const [px] = toPx(game, x, 0);
    ctx.strokeStyle = colour; ctx.lineWidth = width;
    ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(px, yTop); ctx.lineTo(px, yBot); ctx.stroke();
    ctx.setLineDash([]);
  };
  line(SHEET.hogNearX, '#d23b3b', 5);
  line(SHEET.hogFarX, '#d23b3b', 5);
  line(SHEET.houseX, '#2b6ea8', 3);
  line(SHEET.backX, '#2b6ea8', 3);
  ctx.strokeStyle = 'rgba(43,110,168,.5)'; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
  ctx.beginPath(); ctx.moveTo(24, VIEW.cy); ctx.lineTo(1256, VIEW.cy); ctx.stroke();
  ctx.setLineDash([]);
  // Hack.
  const [hackX] = toPx(game, SHEET.hackX, 0);
  if (hackX > 0 && hackX < 1280) {
    ctx.fillStyle = '#33475c';
    ctx.fillRect(hackX - 5, VIEW.cy - 26, 10, 52);
  }
  void x0; void x1; void scale;
}

function drawHouse(ctx, game) {
  const [cx, cy] = toPx(game, SHEET.houseX, 0);
  const scale = viewScale(game);
  const rings = [
    [1.83, '#2b6ea8'], [1.22, '#ffffff'], [0.61, '#d23b3b'], [0.15, '#ffffff'],
  ];
  for (const [r, colour] of rings) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * scale, r * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.fill();
    ctx.strokeStyle = 'rgba(20,60,95,.55)'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.fillStyle = '#123a5c'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('BUTTON', cx, cy - 1.83 * scale - 8);
  ctx.textAlign = 'left';
}

function drawStones(ctx, game) {
  const counting = new Set(countingStones(game.stones).map(s => s.id));
  const colours = game.colorblind ? TEAM_COLOURS_CB : TEAM_COLOURS;
  const sorted = [...game.stones].sort((a, b) => a.y - b.y);
  for (const s of sorted) {
    const [px, py] = toPx(game, s.x, s.y);
    if (px < -40 || px > 1320) continue;
    const r = SHEET.stoneR * viewScale(game) * 1.55;
    ctx.beginPath(); ctx.ellipse(px + 3, py + 5, r, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,70,105,.28)'; ctx.fill();          // shadow
    const granite = ctx.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.2, px, py, r);
    granite.addColorStop(0, '#f2f5f7'); granite.addColorStop(0.7, '#b9c6cf'); granite.addColorStop(1, '#7e939f');
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = granite; ctx.fill();
    ctx.strokeStyle = '#546b78'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(px, py, r * 0.62, 0, Math.PI * 2); // running band
    ctx.strokeStyle = 'rgba(84,107,120,.6)'; ctx.lineWidth = 3; ctx.stroke();
    // Coloured handle, rotated by the stone's spin.
    ctx.save(); ctx.translate(px, py); ctx.rotate(s.spin || 0);
    ctx.fillStyle = colours[s.team];
    roundRect(ctx, -r * 0.52, -r * 0.20, r * 1.04, r * 0.40, r * 0.2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.20, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
    if (counting.has(s.id)) {                                     // counting pulse
      ctx.beginPath(); ctx.arc(px, py, r + 5 + Math.sin(game.time * 4) * 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3; ctx.stroke();
    }
    if (s.guard) {
      ctx.fillStyle = '#8a5d00'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('GUARD', px, py - r - 6); ctx.textAlign = 'left';
    }
  }
}

function drawBrushTrails(ctx, game) {
  for (const s of game.stones) {
    if (!s.trail || s.trail.length < 2) continue;
    ctx.beginPath();
    s.trail.forEach((p, i) => {
      const [px, py] = toPx(game, p.x, p.y);
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    });
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 13;
    ctx.lineCap = 'round'; ctx.stroke();
    ctx.strokeStyle = 'rgba(90,170,225,.55)'; ctx.lineWidth = 5; ctx.stroke();
  }
  // The brush itself, working in front of the sliding stone.
  const live = game.liveStone;
  if (live && game.sweeping) {
    const [px, py] = toPx(game, live.x + 0.55, live.y);
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.sin(game.time * 26) * 0.35);
    ctx.fillStyle = '#f5b93f'; roundRect(ctx, -6, -26, 12, 52, 5); ctx.fill();
    ctx.strokeStyle = '#8a5d00'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#6b4a12'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(34, -44); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#0b3a5c'; ctx.font = '800 14px system-ui';
    ctx.fillText('SWEEP!', px - 58, py - 40);
  }
}

function drawTrajectoryPreview(ctx, game) {
  const { stones, shot } = simulateShot(game.stones, game.turn,
    game.aimAngle, weightToSpeed(game.weight), game.curl, game.ice);
  void stones;
  // Re-simulate collecting the path, so the dots show the curl honestly.
  const copy = game.stones.map(s => ({ ...s, vx: 0, vy: 0, trail: [] }));
  const ghost = makeStone(game.turn, SHEET.hackX, 0);
  ghost.vx = Math.cos(game.aimAngle) * weightToSpeed(game.weight);
  ghost.vy = Math.sin(game.aimAngle) * weightToSpeed(game.weight);
  ghost.curl = game.curl; ghost.delivered = true;
  copy.push(ghost);
  ctx.fillStyle = 'rgba(11,58,92,.75)';
  for (let t = 0; t < 40; t += 1 / 60) {
    if (!stepPhysics(copy, 1 / 60, game.ice, -1)) break;
    if (Math.round(t * 60) % 7 === 0) {
      const [px, py] = toPx(game, ghost.x, ghost.y);
      if (px > 0 && px < 1280) { ctx.beginPath(); ctx.arc(px, py, 3.4, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  const [gx, gy] = toPx(game, ghost.x, ghost.y);
  ctx.beginPath(); ctx.arc(gx, gy, SHEET.stoneR * viewScale(game) * 1.55, 0, Math.PI * 2);
  ctx.strokeStyle = TEAM_COLOURS[game.turn]; ctx.lineWidth = 3;
  ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
  void shot;
}

function drawAimLine(ctx, game) {
  const [hx, hy] = toPx(game, SHEET.hackX, 0);
  const tx = hx + Math.cos(game.aimAngle) * 260;
  const ty = hy + Math.sin(game.aimAngle) * 260;
  ctx.strokeStyle = 'rgba(11,58,92,.65)'; ctx.lineWidth = 3; ctx.setLineDash([10, 7]);
  ctx.beginPath(); ctx.moveTo(Math.max(hx, 26), hy); ctx.lineTo(tx, ty); ctx.stroke();
  ctx.setLineDash([]);
}

function drawSheetLabels(ctx, game) {
  ctx.font = '700 12px system-ui'; ctx.fillStyle = '#7a1f1f';
  const [hog] = toPx(game, SHEET.hogFarX, 0);
  if (hog > 30 && hog < 1240) ctx.fillText('HOG LINE', hog - 30, VIEW.cy - SHEET.width / 2 * viewScale(game) - 34);
  const [fg] = toPx(game, (SHEET.hogFarX + SHEET.houseX - SHEET.houseR) / 2, 0);
  ctx.fillStyle = '#8a5d00';
  if (fg > 30 && fg < 1240) ctx.fillText('FREE-GUARD ZONE', fg - 52, VIEW.cy + SHEET.width / 2 * viewScale(game) + 44);
  if (game.paused) {
    ctx.fillStyle = 'rgba(6,24,42,.55)'; ctx.fillRect(0, 0, 1280, 620);
    ctx.fillStyle = '#fff'; ctx.font = '800 44px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED', 640, 320); ctx.textAlign = 'left';
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function updateHud(game) {
  const $ = id => document.getElementById(id);
  $('score-you').textContent = game.score[0];
  $('score-opp').textContent = game.score[1];
  $('name-you').textContent = game.names[0];
  $('name-opp').textContent = game.names[1];
  $('hammer-you').textContent = game.hammer === 0 ? '🔨' : '';
  $('hammer-opp').textContent = game.hammer === 1 ? '🔨' : '';
  $('end-now').textContent = Math.min(game.end, game.endsTotal);
  $('end-total').textContent = game.endsTotal;
  $('stones-left').textContent =
    `${game.stonesLeft[0]} v ${game.stonesLeft[1]} stones · ${game.modeLabel}`;
  $('commentary').textContent = game.commentary;
  $('readout-turn').textContent = game.state === 'aim'
    ? `${game.names[game.turn]} to throw · ${shotNameForWeight(game.weight)}`
    : game.state === 'sliding' ? 'Stone away…' : '—';
  $('readout-curl').textContent = game.curl > 0 ? 'curl ⟳ in-turn (Q/E)' : 'curl ⟲ out-turn (Q/E)';
  $('readout-ice').textContent = `ice: ${game.ice.label} · curl ${game.ice.curl.toFixed(2)}×`;
  $('readout-winprob').textContent =
    `win chance ${Math.round(winProbability(game) * 100)}% · hammer ${game.names[game.hammer]}`;
  $('weight-fill').style.transform = `scaleX(${1 - game.weight})`;
  $('weight-needle').style.left = `${game.weight * 100}%`;
  const st = game.stats;
  $('stat-draw').textContent = `Draws ${st.drawsMade}/${st.draws}`;
  $('stat-takeout').textContent = `Take-outs ${st.takeoutsMade}/${st.takeouts}`;
  $('stat-guard').textContent = `Guards ${st.guardsMade}/${st.guards}`;
  $('stat-sweep').textContent = `Swept ${st.sweepSeconds.toFixed(1)}s`;
  $('stat-best').textContent = `Best shot ${st.bestShot || '—'}`;
}


// End-by-end score strip painted on the ice, the way club scoreboards
// hang over the sheet: every end, both teams, hammer marked.
function drawEndScoreStrip(ctx, game) {
  const x = 42, y = 238, cell = 44;
  ctx.fillStyle = 'rgba(8,38,64,.88)';
  roundRect(ctx, x - 12, y - 34, cell * (game.endsTotal + 3) + 8, 128, 12); ctx.fill();
  ctx.strokeStyle = '#3d7cab'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffd94d'; ctx.font = '800 14px system-ui';
  ctx.fillText('SCORE BY END', x, y - 12);
  ctx.font = '700 13px system-ui'; ctx.fillStyle = '#9fc6e2';
  ctx.fillText('END', x, y + 14);
  for (let i = 0; i < game.endsTotal; i++)
    ctx.fillText(String(i + 1), x + cell * (i + 2) + 8, y + 14);
  ctx.fillText('TOT', x + cell * (game.endsTotal + 2), y + 14);
  const rows = [[game.names[0], 0, TEAM_COLOURS[0]], [game.names[1], 1, TEAM_COLOURS[1]]];
  rows.forEach(([name, team, colour], row) => {
    const ry = y + 44 + row * 34;
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x + 7, ry - 5, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaf6ff'; ctx.font = '700 13px system-ui';
    ctx.fillText(name.slice(0, 7), x + 18, ry);
    ctx.font = '15px system-ui';
    for (let i = 0; i < game.endsTotal; i++) {
      const v = game.endScores[i] ? game.endScores[i][team] : (i + 1 === game.end ? '·' : '');
      ctx.fillText(String(v), x + cell * (i + 2) + 8, ry);
    }
    ctx.font = '800 17px system-ui'; ctx.fillStyle = '#ffd94d';
    ctx.fillText(String(game.score[team]), x + cell * (game.endsTotal + 2) + 4, ry);
    if (game.hammer === team) ctx.fillText('🔨', x + cell * (game.endsTotal + 2) + 26, ry);
  });
}
