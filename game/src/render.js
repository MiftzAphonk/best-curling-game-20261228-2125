// Aurora Ice — drawing the sheet from above: pebbled ice, the house,
// both teams' granite, brush trails, aim line and the on-ice HUD that
// always shows the end, the hammer and the score.

import { SHEET, TEAMS } from './config.js';
import { distToButton, inHouse } from './physics.js';

export const VIEW = {
  width: 1280, height: 560,
  sheetX: 46, sheetY: 96, sheetW: 1188, sheetH: 384,
  worldMinX: -0.7, worldMaxX: 29.7, worldHalfY: 5.15,
};

export function worldToScreen(x, y) {
  const sx = VIEW.sheetX + (x - VIEW.worldMinX)
    / (VIEW.worldMaxX - VIEW.worldMinX) * VIEW.sheetW;
  const sy = VIEW.sheetY + VIEW.sheetH / 2 - y / VIEW.worldHalfY * (VIEW.sheetH / 2);
  return { x: sx, y: sy };
}

export function screenToWorld(px, py) {
  const x = VIEW.worldMinX + (px - VIEW.sheetX) / VIEW.sheetW
    * (VIEW.worldMaxX - VIEW.worldMinX);
  const y = (VIEW.sheetY + VIEW.sheetH / 2 - py) / (VIEW.sheetH / 2) * VIEW.worldHalfY;
  return { x, y };
}

function scaleX() { return VIEW.sheetW / (VIEW.worldMaxX - VIEW.worldMinX); }
function scaleY() { return VIEW.sheetH / (2 * VIEW.worldHalfY); }

// Deterministic pebble: the same ice every frame, no flicker.
function pebbleDots() {
  const dots = [];
  let seed = 20261228;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 2600; i++) {
    dots.push({ x: rand(), y: rand(), r: 0.6 + rand() * 1.5, a: 0.05 + rand() * 0.13 });
  }
  return dots;
}
const PEBBLES = pebbleDots();

export function drawScene(ctx, game, now) {
  drawSurround(ctx, game, now);
  drawIce(ctx, game);
  drawLines(ctx, game);
  drawHouse(ctx);
  drawTrails(ctx, game);
  if (game.previewPath && game.phase === 'aim') drawPreview(ctx, game);
  if (game.phase === 'aim' && game.turn === 0) drawAim(ctx, game, now);
  for (const stone of game.stones) if (!stone.out) drawStone(ctx, stone, game, now);
  if (game.replayGhost) drawGhost(ctx, game.replayGhost);
  drawBrushes(ctx, game, now);
  drawParticles(ctx, game);
  drawIceHud(ctx, game, now);
}

function drawSurround(ctx, game, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#0a2148');
  grad.addColorStop(0.55, '#0d2c5c');
  grad.addColorStop(1, '#081a38');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Aurora ribbons drifting over the boards.
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= VIEW.width; x += 32) {
      const y = 26 + band * 15 + Math.sin(x * 0.006 + now * 0.00035 + band * 1.7) * 13;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = ['rgba(64,255,196,0.34)', 'rgba(96,200,255,0.26)', 'rgba(180,140,255,0.22)'][band];
    ctx.lineWidth = 9 - band * 2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  // Stars.
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 70; i++) {
    const x = (i * 173) % VIEW.width;
    const y = (i * 67) % 84;
    ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 16;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // Boards with the club's name, top and bottom of the sheet.
  ctx.fillStyle = '#123a6e';
  ctx.fillRect(VIEW.sheetX - 14, VIEW.sheetY - 30, VIEW.sheetW + 28, 22);
  ctx.fillRect(VIEW.sheetX - 14, VIEW.sheetY + VIEW.sheetH + 8, VIEW.sheetW + 28, 22);
  ctx.fillStyle = '#bfe6ff';
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('N O R T H L I G H T   C U R L I N G   C L U B        ·        A U R O R A   C I R C U I T',
    VIEW.width / 2, VIEW.sheetY - 19);
  ctx.fillText('S W E E P   H A R D   ·   M I N D   T H E   H O G   L I N E   ·   H A M M E R   T H R O W S   L A S T',
    VIEW.width / 2, VIEW.sheetY + VIEW.sheetH + 19);
}

function drawIce(ctx, game) {
  const { sheetX: x, sheetY: y, sheetW: w, sheetH: h } = VIEW;
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#e8f4fd');
  grad.addColorStop(0.45, '#d7ecfa');
  grad.addColorStop(0.78, '#e2f1fc');
  grad.addColorStop(1, '#cfe7f8');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.save();
  roundRect(ctx, x, y, w, h, 14);
  ctx.clip();
  // Pebbled texture.
  for (const dot of PEBBLES) {
    ctx.fillStyle = `rgba(120,170,215,${dot.a})`;
    ctx.beginPath();
    ctx.arc(x + dot.x * w, y + dot.y * h, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Long skating sheen bands.
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x, y + 30 + i * 76, w, 26);
  }
  // Free-guard zone tint between far hog line and the house.
  const fgA = worldToScreen(SHEET.farHogX, SHEET.halfWidth);
  const fgB = worldToScreen(SHEET.teeX, -SHEET.halfWidth);
  ctx.fillStyle = 'rgba(255,210,63,0.13)';
  ctx.fillRect(fgA.x, fgA.y, fgB.x - fgA.x, fgB.y - fgA.y);
  ctx.fillStyle = 'rgba(146,104,0,0.75)';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FREE-GUARD ZONE', (fgA.x + fgB.x) / 2, fgA.y + 15);
  ctx.restore();
  ctx.strokeStyle = 'rgba(70,130,190,0.65)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
}

function drawLines(ctx, game) {
  const top = worldToScreen(0, SHEET.halfWidth);
  const bottom = worldToScreen(0, -SHEET.halfWidth);
  const line = (worldX, color, width, dash = []) => {
    const p = worldToScreen(worldX, 0);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(p.x, top.y); ctx.lineTo(p.x, bottom.y); ctx.stroke();
    ctx.setLineDash([]);
  };
  // Centre line and sidelines.
  const left = worldToScreen(-0.4, 0), right = worldToScreen(29.4, 0);
  ctx.strokeStyle = 'rgba(90,150,205,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(left.x, left.y); ctx.lineTo(right.x, right.y); ctx.stroke();
  for (const side of [SHEET.halfWidth, -SHEET.halfWidth]) {
    const a = worldToScreen(-0.4, side), b = worldToScreen(29.4, side);
    ctx.strokeStyle = '#1756a9'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  line(SHEET.nearHogX, '#e23b30', 5);
  line(SHEET.farHogX, '#e23b30', 5);
  line(SHEET.teeX, 'rgba(23,86,169,0.8)', 2);
  line(SHEET.backX, 'rgba(23,86,169,0.8)', 2);
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = (worldX, text, color) => {
    const p = worldToScreen(worldX, -SHEET.halfWidth);
    ctx.fillStyle = color;
    ctx.fillText(text, p.x, p.y - 12);
  };
  label(SHEET.nearHogX, 'HOG', '#c22e24');
  label(SHEET.farHogX, 'HOG', '#c22e24');
  label(SHEET.backX, 'BACK', '#1756a9');
  // The hack: two footholds the deliverer pushes from.
  const hack = worldToScreen(SHEET.hackX, 0);
  ctx.fillStyle = '#274b73';
  for (const dy of [-16, 16]) {
    roundRect(ctx, hack.x - 16, hack.y + dy - 6, 32, 12, 5);
    ctx.fill();
  }
  ctx.fillStyle = '#1756a9';
  ctx.fillText('HACK', hack.x, hack.y + 44);
  // Waiting stones racked beside the hack, one row per team.
  drawRack(ctx, game, 0, 1);
  drawRack(ctx, game, 1, -1);
}

function drawRack(ctx, game, team, side) {
  const left = game.stonesLeft ? game.stonesLeft[team] : 0;
  const start = worldToScreen(0.15, side * (SHEET.halfWidth - 0.45));
  for (let i = 0; i < left; i++) {
    const x = start.x + i * 25;
    drawMiniStone(ctx, x, start.y, TEAMS[team], 10);
  }
}

export function drawMiniStone(ctx, x, y, team, r) {
  ctx.beginPath(); ctx.arc(x, y + 2, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,80,120,0.30)'; ctx.fill();
  const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r);
  grad.addColorStop(0, '#fdfefe'); grad.addColorStop(0.7, '#c9d6e2'); grad.addColorStop(1, '#8fa5ba');
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(70,100,135,0.8)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = team.handle; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r * 0.20, 0, Math.PI * 2);
  ctx.fillStyle = '#f4fbff'; ctx.fill();
}

function drawHouse(ctx) {
  const centre = worldToScreen(SHEET.teeX, 0);
  const rings = [
    [SHEET.ringRadii[0], '#1756a9'],
    [SHEET.ringRadii[1], '#f4fbff'],
    [SHEET.ringRadii[2], '#e23b30'],
    [SHEET.ringRadii[3], '#f4fbff'],
  ];
  for (const [radius, color] of rings) {
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, radius * scaleX(), radius * scaleY(), 0, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = 'rgba(90,140,190,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // Button dot and ring labels.
  ctx.beginPath(); ctx.arc(centre.x, centre.y, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#1756a9'; ctx.fill();
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('12 FT', centre.x, centre.y - SHEET.ringRadii[0] * scaleY() + 14);
  ctx.fillStyle = '#1756a9';
  ctx.fillText('8 FT', centre.x, centre.y - SHEET.ringRadii[1] * scaleY() + 14);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillText('4 FT', centre.x, centre.y - SHEET.ringRadii[2] * scaleY() + 13);
}

// The polished path a delivered stone and its brushes leave behind.
function drawTrails(ctx, game) {
  for (const trail of game.trails) {
    if (trail.points.length < 2) continue;
    ctx.save();
    ctx.globalAlpha = trail.alpha;
    ctx.strokeStyle = trail.swept ? 'rgba(255,255,255,0.95)' : 'rgba(190,225,250,0.85)';
    ctx.lineWidth = trail.swept ? 17 : 11;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    trail.points.forEach((p, i) => {
      const s = worldToScreen(p.x, p.y);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.stroke();
    // Brush ticks across the swept part of the trail.
    if (trail.swept) {
      ctx.strokeStyle = 'rgba(120,190,235,0.75)';
      ctx.lineWidth = 2;
      for (let i = 2; i < trail.points.length; i += 2) {
        const a = worldToScreen(trail.points[i - 1].x, trail.points[i - 1].y);
        const b = worldToScreen(trail.points[i].x, trail.points[i].y);
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len * 11, ny = dx / len * 11;
        ctx.beginPath();
        ctx.moveTo(b.x - nx, b.y - ny);
        ctx.lineTo(b.x + nx, b.y + ny);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawPreview(ctx, game) {
  const path = game.previewPath;
  ctx.save();
  for (let i = 1; i < path.length; i++) {
    const p = worldToScreen(path[i].x, path[i].y);
    const fade = 1 - i / path.length;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.5 + fade * 2.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,176,58,${0.28 + fade * 0.6})`;
    ctx.fill();
  }
  if (path.length) {
    const end = worldToScreen(path[path.length - 1].x, path[path.length - 1].y);
    ctx.beginPath(); ctx.arc(end.x, end.y, SHEET.stoneR * scaleX(), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,140,0,0.9)'; ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawAim(ctx, game, now) {
  const from = worldToScreen(SHEET.hackX, 0);
  const reach = 7.5;
  const to = worldToScreen(SHEET.hackX + Math.cos(game.aimAngle) * reach,
    Math.sin(game.aimAngle) * reach);
  ctx.save();
  ctx.strokeStyle = 'rgba(11,122,98,0.85)';
  ctx.lineWidth = 3; ctx.setLineDash([10, 7]);
  ctx.lineDashOffset = -now * 0.03;
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
  ctx.setLineDash([]);
  // Broom target where the skip stands.
  const broom = worldToScreen(SHEET.teeX - 0.2,
    Math.tan(game.aimAngle) * (SHEET.teeX - SHEET.hackX));
  ctx.strokeStyle = TEAMS[0].handle; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(broom.x - 13, broom.y); ctx.lineTo(broom.x + 13, broom.y);
  ctx.moveTo(broom.x, broom.y - 13); ctx.lineTo(broom.x, broom.y + 13);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(broom.x, broom.y, 17, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(18,194,160,0.65)'; ctx.lineWidth = 2; ctx.stroke();
  // Curl arrow showing which way the stone will bend.
  const bend = game.curl;
  if (Math.abs(bend) > 0.01) {
    const mid = worldToScreen(SHEET.hackX + 4.6, Math.sin(game.aimAngle) * 4.6);
    ctx.strokeStyle = bend > 0 ? '#1756a9' : '#e23b30';
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(mid.x, mid.y + (bend > 0 ? 34 : -34), 34,
      bend > 0 ? Math.PI * 1.15 : Math.PI * 0.85,
      bend > 0 ? Math.PI * 1.75 : Math.PI * 0.25, bend < 0);
    ctx.stroke();
    ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
    ctx.fillStyle = bend > 0 ? '#1756a9' : '#e23b30';
    ctx.textAlign = 'center';
    ctx.fillText(bend > 0 ? 'CURLS THIS WAY' : 'CURLS THIS WAY',
      mid.x, mid.y + (bend > 0 ? 86 : -78));
  }
  ctx.restore();
}

function drawStone(ctx, stone, game, now) {
  const p = worldToScreen(stone.x, stone.y);
  const r = SHEET.stoneR * scaleX();
  const team = TEAMS[stone.team];
  const isShot = game.shotStoneId === stone.id && inHouse(stone);
  if (isShot) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 7 + Math.sin(now * 0.006) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3.5; ctx.stroke();
  }
  if (stone.moving) {
    ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = team.glow; ctx.fill();
  }
  // Shadow, granite body with speckles, coloured handle that rotates.
  ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 5, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,80,120,0.35)'; ctx.fill();
  const grad = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.15, p.x, p.y, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#dbe7f1');
  grad.addColorStop(0.85, '#a9bccd');
  grad.addColorStop(1, '#7e97ad');
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(70,100,135,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(90,120,150,0.5)';
  for (let i = 0; i < 9; i++) {
    const a = stone.angle * 0.4 + i * 2.4;
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(a) * r * 0.72, p.y + Math.sin(a) * r * 0.72, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Handle: a coloured grip across the top, turning with the stone.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(stone.angle);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = team.handle; ctx.fill();
  ctx.strokeStyle = team.handleDark; ctx.lineWidth = 2; ctx.stroke();
  roundRect(ctx, -r * 0.52, -r * 0.17, r * 1.04, r * 0.34, r * 0.16);
  const grip = ctx.createLinearGradient(0, -r * 0.17, 0, r * 0.17);
  grip.addColorStop(0, '#ffffff'); grip.addColorStop(0.35, team.handle); grip.addColorStop(1, team.handleDark);
  ctx.fillStyle = grip; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
  if (stone.delivered && game.phase === 'sliding') {
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#123a6e';
    ctx.fillText(team.name.toUpperCase(), p.x, p.y - r - 10);
  }
}

function drawGhost(ctx, ghost) {
  const p = worldToScreen(ghost.x, ghost.y);
  const r = SHEET.stoneR * scaleX();
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe9a8'; ctx.fill();
  ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = TEAMS[ghost.team].handle; ctx.fill();
  ctx.restore();
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a5a08';
  ctx.fillText('REPLAY', p.x, p.y - r - 12);
}

// Two sweepers with brushes working the ice just ahead of the stone.
function drawBrushes(ctx, game, now) {
  const stone = game.slidingStone;
  if (!stone || !stone.moving) return;
  const p = worldToScreen(stone.x, stone.y);
  const speed = Math.hypot(stone.vx, stone.vy);
  const dirX = speed > 0 ? stone.vx / speed : 1;
  const dirY = speed > 0 ? stone.vy / speed : 0;
  const sweeping = game.sweeping > 0.05;
  const scrub = sweeping ? Math.sin(now * 0.045) * 13 : Math.sin(now * 0.008) * 3;
  for (const side of [-1, 1]) {
    const bx = p.x + dirX * 34 - dirY * side * 22 + (-dirY) * scrub * side;
    const by = p.y + dirY * 34 + dirX * side * 22 + dirX * scrub * side;
    // Brush head: a wide pad angled across the stone's path.
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.atan2(dirY, dirX) + Math.PI / 2 + (sweeping ? Math.sin(now * 0.045) * 0.35 : 0));
    roundRect(ctx, -17, -5, 34, 10, 4);
    ctx.fillStyle = sweeping ? '#ffd23f' : '#c8d8e8';
    ctx.fill();
    ctx.strokeStyle = '#7a5a00'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(90,120,150,0.8)';
    for (let i = -14; i <= 14; i += 4) ctx.fillRect(i, 4, 2, 5);
    ctx.restore();
    // Handle up to the sweeper's hands, and the sweeper from above:
    // shoulders, head, team colours.
    const hx = bx - dirX * 34 - dirY * side * 12;
    const hy = by - dirY * 34 + dirX * side * 12;
    ctx.strokeStyle = '#5a4326'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(hx, hy, 13, 10, Math.atan2(dirY, dirX), 0, Math.PI * 2);
    ctx.fillStyle = TEAMS[stone.team].handle; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f2c9a0'; ctx.fill();
    ctx.beginPath(); ctx.arc(hx - dirX * 2, hy - dirY * 2, 6.5, Math.PI, Math.PI * 2);
    ctx.fillStyle = TEAMS[stone.team].handleDark; ctx.fill();
  }
  if (sweeping) {
    ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b97a12';
    ctx.fillText('SWEEPING — LINE HELD, WEIGHT CARRIED', p.x, p.y - 52);
  }
}

function drawParticles(ctx, game) {
  for (const particle of game.particles) {
    ctx.globalAlpha = Math.max(0, particle.life);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// End, hammer and score, big enough to read in a thumbnail.
function drawIceHud(ctx, game, now) {
  ctx.save();
  ctx.textBaseline = 'middle';
  // Left plate: end + hammer.
  plate(ctx, 18, 14, 330, 56);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 25px "Trebuchet MS", sans-serif';
  ctx.fillText(`END ${game.end} / ${game.totalEnds}`, 34, 43);
  const hammerTeam = TEAMS[game.hammer];
  ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`HAMMER: ${hammerTeam.name.toUpperCase()}`, 196, 43);
  // Centre plate: the score.
  plate(ctx, 492, 14, 296, 56);
  ctx.textAlign = 'center';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = TEAMS[0].handle;
  ctx.fillText('AURORA', 566, 32);
  ctx.fillStyle = TEAMS[1].handle;
  ctx.fillText('EMBER', 714, 32);
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${game.scores[0]}  —  ${game.scores[1]}`, 640, 55);
  // Right plate: who is lying shot, stones to come.
  plate(ctx, 900, 14, 362, 56);
  ctx.textAlign = 'left';
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#bfe6ff';
  const lying = game.lying;
  const lyingText = lying
    ? `LYING: ${TEAMS[lying.team].name.toUpperCase()} × ${lying.points}`
    : 'HOUSE EMPTY — DRAW IN';
  ctx.fillText(lyingText, 916, 32);
  ctx.font = '14px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#8fb8dd';
  ctx.fillText(`Stones left  Aurora ${game.stonesLeft[0]}  ·  Ember ${game.stonesLeft[1]}`
    + (game.mode === 'challenge' ? '  ·  CHALLENGE' : ''), 916, 55);
  ctx.restore();
}

function plate(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(6,24,50,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

export function nearestStoneLabel(stones) {
  const inPlay = stones.filter(inHouse)
    .sort((a, b) => distToButton(a) - distToButton(b));
  return inPlay.length ? TEAMS[inPlay[0].team].name : 'nobody';
}
