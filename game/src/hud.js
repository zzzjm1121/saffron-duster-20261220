// Heads-up display and screens: altitude / speed / heading tapes, compass
// ribbon, objective banner with direction arrow, fuel / hull / hopper bars,
// valley chart minimap, warnings, title, briefing, help and debrief.
// One job: tell the pilot everything the instruments know.

import { VIEW_W, VIEW_H, UI, RUNWAY, VILLAGE, clamp, headingDeg, wrapAngle } from './config.js';
import { riverCenterX, SPRAY_ROWS, FIRE_SITES } from './terrain.js';
import { currentObjective, objectiveDistance, objectiveProgress, gradeForScore } from './missions.js';
import { CONTROL_LINES } from './input.js';

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.fillStyle = UI.panel;
  ctx.strokeStyle = UI.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill(); ctx.stroke();
}
function text(ctx, str, x, y, size, color = UI.ink, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// Vertical tape (speed on the left, altitude on the right) with a centre box.
function drawTape(ctx, x, label, value, unit, step, format) {
  const top = 168, height = 330, cy = top + height / 2;
  panel(ctx, x, top, 92, height, 10);
  text(ctx, label, x + 46, top + 20, 13, UI.dim, 'center');
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 4, top + 36, 84, height - 46); ctx.clip();
  const pxPerUnit = 44 / step;
  const first = Math.floor((value - 200 / pxPerUnit) / step) * step;
  for (let v = first; v < value + 220 / pxPerUnit; v += step) {
    if (v < 0) continue;
    const y = cy - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(255,247,232,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.lineTo(x + 34, y); ctx.stroke();
    text(ctx, format(v), x + 80, y, 15, UI.ink, 'right', 600);
  }
  ctx.restore();
  // Centre readout box with pointer.
  ctx.fillStyle = '#1c1712';
  ctx.strokeStyle = UI.accent; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x + 8, cy - 24, 76, 48, 8); ctx.fill(); ctx.stroke();
  text(ctx, format(Math.round(value)), x + 46, cy - 6, 24, '#ffd98a', 'center', 800);
  text(ctx, unit, x + 46, cy + 15, 12, UI.dim, 'center');
}

function drawCompass(ctx, plane) {
  const w = 520, x = VIEW_W / 2 - w / 2, y = 18;
  panel(ctx, x, y, w, 52, 10);
  const heading = headingDeg(plane.heading);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 6, y + 4, w - 12, 44); ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -90; d <= 90; d += 5) {
    const degValue = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
    const sx = VIEW_W / 2 + (degValue - heading + (degValue - heading > 180 ? -360 : degValue - heading < -180 ? 360 : 0)) * pxPerDeg;
    if (sx < x + 8 || sx > x + w - 8) continue;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[degValue];
    ctx.strokeStyle = 'rgba(255,247,232,0.7)'; ctx.lineWidth = cardinal ? 2.2 : 1.2;
    ctx.beginPath(); ctx.moveTo(sx, y + 34); ctx.lineTo(sx, y + (cardinal ? 22 : 28)); ctx.stroke();
    if (cardinal) text(ctx, cardinal, sx, y + 14, 16, cardinal === 'N' ? UI.accent : UI.ink, 'center', 800);
    else if (degValue % 30 === 0) text(ctx, `${degValue / 10}`, sx, y + 14, 13, UI.dim, 'center', 600);
  }
  ctx.restore();
  ctx.fillStyle = UI.accent;
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 9, y + 52); ctx.lineTo(VIEW_W / 2 + 9, y + 52); ctx.lineTo(VIEW_W / 2, y + 40);
  ctx.closePath(); ctx.fill();
  text(ctx, `HDG ${String(Math.round(heading)).padStart(3, '0')}°`, VIEW_W / 2, y + 66, 15, '#ffd98a', 'center', 800);
}

function drawBar(ctx, x, y, w, label, fraction, color, valueText) {
  text(ctx, label, x, y, 13, UI.dim, 'left', 700);
  ctx.fillStyle = 'rgba(20,16,12,0.65)';
  ctx.beginPath(); ctx.roundRect(x + 74, y - 8, w, 16, 7); ctx.fill();
  ctx.fillStyle = color;
  if (fraction > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 76, y - 6, (w - 4) * clamp(fraction, 0, 1), 12, 6); ctx.fill();
  }
  text(ctx, valueText, x + 84 + w, y, 14, UI.ink, 'left', 700);
}

// Valley chart: river, strip, village, rows, fires, objective, aeroplane.
function drawMinimap(ctx, plane, mission) {
  const size = 196, x = VIEW_W - size - 22, y = VIEW_H - size - 22;
  panel(ctx, x, y, size, size, 12);
  text(ctx, 'VALLEY CHART', x + size / 2, y + 16, 12, UI.dim, 'center');
  const scale = (size - 26) / 3400;
  const mapX = (wx) => x + size / 2 + wx * scale;
  const mapY = (wz) => y + size / 2 + wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 5, y + 26, size - 10, size - 32, 9); ctx.clip();
  ctx.fillStyle = 'rgba(90,110,64,0.5)';
  ctx.fillRect(x, y, size, size);
  // Terraces hint: contour arcs east and west.
  ctx.strokeStyle = 'rgba(232,188,85,0.4)'; ctx.lineWidth = 5;
  for (const off of [420, 760, 1120]) {
    ctx.beginPath(); ctx.ellipse(mapX(0), mapY(0), off * scale, 1500 * scale, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // River.
  ctx.strokeStyle = '#5db6dd'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = -1700; z <= 1700; z += 90) {
    const sx = mapX(riverCenterX(z)), sy = mapY(z);
    if (z === -1700) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  ctx.stroke();
  // Spray rows and fires.
  for (const row of SPRAY_ROWS) {
    ctx.fillStyle = 'rgba(255,214,90,0.85)';
    ctx.fillRect(mapX(row.x) - 3, mapY(row.z) - 8, 6, 16);
  }
  for (const site of FIRE_SITES) {
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath(); ctx.arc(mapX(site.x), mapY(site.z), 4.4, 0, Math.PI * 2); ctx.fill();
  }
  // Runway and village.
  ctx.fillStyle = '#e8e2d4';
  ctx.fillRect(mapX(RUNWAY.x) - 2.6, mapY(RUNWAY.zFar), 5.2, (RUNWAY.zNear - RUNWAY.zFar) * scale);
  text(ctx, '36', mapX(RUNWAY.x) - 13, mapY(RUNWAY.zNear), 11, UI.ink, 'center', 800);
  ctx.fillStyle = '#f0d9ae';
  ctx.beginPath(); ctx.arc(mapX(VILLAGE.x), mapY(VILLAGE.z), 6, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'Amberford', mapX(VILLAGE.x), mapY(VILLAGE.z) + 15, 10.5, UI.ink, 'center', 600);
  // Objective marker, pulsing.
  const objective = currentObjective(mission);
  if (objective) {
    const pulse = 7 + Math.sin(performance.now() / 240) * 2.4;
    ctx.strokeStyle = UI.accent; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(mapX(objective.x), mapY(objective.z), pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = UI.accent;
    ctx.beginPath(); ctx.arc(mapX(objective.x), mapY(objective.z), 3, 0, Math.PI * 2); ctx.fill();
  }
  // Aeroplane arrow.
  ctx.save();
  ctx.translate(mapX(plane.x), mapY(plane.z));
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff7e8';
  ctx.strokeStyle = '#7a2e35'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 3.4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N ↑', x + size - 24, y + 16, 12, UI.accent, 'center', 800);
}

export function drawHud(ctx, state) {
  const { plane, mission, view, time } = state;
  const knots = plane.speed * 1.94384;
  const feet = Math.max(0, plane.y - RUNWAY.elevation) * 3.28084;
  // In the cockpit the lit panel carries speed / altitude / heading, so the
  // tapes, bars and chart step aside and let the instruments read.
  const cockpit = view === 'cockpit';
  if (!cockpit) {
    drawTape(ctx, 22, 'SPEED', knots, 'KNOTS', 20, (v) => `${v}`);
    drawTape(ctx, VIEW_W - 114, 'ALTITUDE', feet, 'FEET', 200, (v) => `${v}`);
  }
  drawCompass(ctx, plane);

  // Objective banner with a steering arrow and distance.
  const objective = currentObjective(mission);
  panel(ctx, VIEW_W / 2 - 330, 92, 660, 64, 12);
  if (objective) {
    const bearing = Math.atan2(objective.x - plane.x, -(objective.z - plane.z));
    const relative = wrapAngle(bearing - plane.heading);
    ctx.save();
    ctx.translate(VIEW_W / 2 - 292, 124);
    ctx.rotate(relative);
    ctx.fillStyle = UI.accent;
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(11, 12); ctx.lineTo(0, 5); ctx.lineTo(-11, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, objective.label, VIEW_W / 2 - 262, 114, 20, UI.ink, 'left', 800);
    const dist = objectiveDistance(objective, plane);
    const progress = objectiveProgress(objective, plane);
    text(ctx, `${dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`}  ·  objective ${mission.current + 1} of ${mission.objectives.length}`,
      VIEW_W / 2 - 262, 140, 15, UI.dim, 'left', 600);
    if (progress > 0) {
      ctx.fillStyle = 'rgba(20,16,12,0.65)';
      ctx.beginPath(); ctx.roundRect(VIEW_W / 2 + 120, 132, 190, 13, 6); ctx.fill();
      ctx.fillStyle = UI.good;
      ctx.beginPath(); ctx.roundRect(VIEW_W / 2 + 122, 134, 186 * progress, 9, 5); ctx.fill();
      text(ctx, `${Math.round(progress * 100)}%`, VIEW_W / 2 + 215, 120, 14, UI.good, 'center', 800);
    }
  } else {
    text(ctx, 'Sortie complete', VIEW_W / 2, 124, 20, UI.good, 'center', 800);
  }

  // Score, clock and sortie name, top-left.
  panel(ctx, 22, 18, 268, 92, 12);
  text(ctx, `${mission.def.number}. ${mission.def.title.toUpperCase()}`, 40, 40, 16, UI.accent, 'left', 800);
  text(ctx, `SCORE ${mission.score.toLocaleString('en-US')}`, 40, 68, 22, UI.ink, 'left', 800);
  const remain = Math.max(0, mission.def.timeLimit - mission.elapsed);
  text(ctx, `${Math.floor(remain / 60)}:${String(Math.floor(remain % 60)).padStart(2, '0')} left · ${view === 'chase' ? 'CHASE CAM' : 'COCKPIT'}`,
    40, 92, 14, remain < 45 ? UI.bad : UI.dim, 'left', 600);

  // Fuel / hull / hopper, bottom-left; throttle quadrant beside them.
  if (!cockpit) {
  panel(ctx, 22, VIEW_H - 138, 330, 116, 12);
  drawBar(ctx, 40, VIEW_H - 108, 150, 'FUEL', plane.fuel / 100,
    plane.fuel < 18 ? UI.bad : UI.accent, `${Math.round(plane.fuel)}%`);
  drawBar(ctx, 40, VIEW_H - 78, 150, 'HULL', plane.hull / 100,
    plane.hull < 40 ? UI.bad : UI.good, `${Math.round(plane.hull)}%`);
  drawBar(ctx, 40, VIEW_H - 48, 150, 'HOPPER', plane.sprayTank / 100, UI.cyan,
    plane.scooping ? 'SCOOPING' : `${Math.round(plane.sprayTank)}%`);
  // Throttle lever.
  const tx = 316, tyTop = VIEW_H - 122, tyBot = VIEW_H - 38;
  ctx.strokeStyle = 'rgba(255,247,232,0.6)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(tx, tyTop); ctx.lineTo(tx, tyBot); ctx.stroke();
  const leverY = tyBot - plane.throttle * (tyBot - tyTop);
  ctx.fillStyle = '#7a2e35';
  ctx.beginPath(); ctx.arc(tx, leverY, 11, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f4ecd8'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'THR', tx, tyTop - 13, 12, UI.dim, 'center', 700);
  drawMinimap(ctx, plane, mission);
  }

  // Warnings, centre screen where they cannot be missed.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, add power', UI.bad]);
  if (plane.fuel <= 0) warnings.push(['ENGINE OUT — glide her home', UI.bad]);
  else if (plane.fuel < 15) warnings.push(['LOW FUEL', UI.warn]);
  if (!plane.onGround && plane.gearDown < 0.5 && plane.y - RUNWAY.elevation < 90 && plane.speed < 40) {
    warnings.push(['GEAR UP — press G before landing', UI.warn]);
  }
  if (plane.spraying && plane.sprayTank < 12) warnings.push(['HOPPER NEARLY EMPTY', UI.warn]);
  warnings.forEach(([label, color], i) => {
    if (Math.sin(time * 7 + i) < -0.55) return;
    const w = 430;
    panel(ctx, VIEW_W / 2 - w / 2, 176 + i * 44, w, 38, 10);
    text(ctx, label, VIEW_W / 2, 195 + i * 44, 18, color, 'center', 800);
  });

  // Transient message line above the panel.
  if (!cockpit && mission.messageTimer > 0 && mission.message) {
    ctx.globalAlpha = clamp(mission.messageTimer, 0, 1);
    panel(ctx, VIEW_W / 2 - 400, VIEW_H - 92, 800, 42, 10);
    text(ctx, mission.message, VIEW_W / 2, VIEW_H - 71, 17, '#ffe9bf', 'center', 700);
    ctx.globalAlpha = 1;
  }

  // Small state readouts bottom-centre: gear, flaps, wind, vertical speed.
  const vsFpm = Math.round(plane.verticalSpeed * 196.85 / 50) * 50;
  if (!cockpit) text(ctx,
    `GEAR ${plane.gearDown > 0.9 ? 'DOWN' : plane.gearDown < 0.1 ? 'UP' : 'MOVING'} · FLAPS ${plane.flaps > 0.6 ? 'FULL' : plane.flaps > 0.1 ? 'HALF' : 'UP'} · V/S ${vsFpm >= 0 ? '+' : ''}${vsFpm} fpm · WIND ${plane.windPush >= 0 ? 'gusting' : 'easing'}`,
    VIEW_W / 2, VIEW_H - 24, 14.5, 'rgba(255,247,232,0.88)', 'center', 600);
}

export function drawTitleScreen(ctx, state) {
  const { missions, selected, time } = state;
  // Title block.
  ctx.fillStyle = 'rgba(24,16,10,0.34)';
  ctx.fillRect(0, 0, VIEW_W, 252);
  text(ctx, 'SAFFRON DUSTER', VIEW_W / 2, 84, 76, '#fff3da', 'center', 900);
  text(ctx, 'Terraced Valley Spray Run', VIEW_W / 2, 140, 30, '#ffd98a', 'center', 700);
  text(ctx, 'A crop-dusting biplane, three sorties, one golden valley. Thread the rings, dust the rows, douse the fires, land her home.',
    VIEW_W / 2, 182, 18, 'rgba(255,247,232,0.92)', 'center', 600);
  text(ctx, 'Pick a sortie — click a card or press 1, 2 or 3', VIEW_W / 2, 220, 17, UI.accent, 'center', 800);

  missions.forEach((def, i) => {
    const w = 372, h = 218, x = 62 + i * (w + 22), y = 428;
    const isSel = i === selected;
    ctx.fillStyle = isSel ? 'rgba(58,38,18,0.88)' : 'rgba(24,20,16,0.72)';
    ctx.strokeStyle = isSel ? UI.accent : UI.panelEdge;
    ctx.lineWidth = isSel ? 3.4 : 1.6;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill(); ctx.stroke();
    const badgeColor = ['#ffb84d', '#7fe0e8', '#e07a9a'][i];
    ctx.fillStyle = badgeColor;
    ctx.beginPath(); ctx.arc(x + 40, y + 42, 24, 0, Math.PI * 2); ctx.fill();
    text(ctx, `${def.number}`, x + 40, y + 43, 26, '#241a10', 'center', 900);
    text(ctx, def.title, x + 78, y + 42, 27, UI.ink, 'left', 800);
    // Brief, wrapped by hand to the card.
    ctx.font = '600 16.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,247,232,0.88)';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const words = def.brief.split(' ');
    let line = '', ly = y + 82;
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > w - 44) {
        ctx.fillText(line, x + 22, ly); ly += 23; line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) ctx.fillText(line, x + 22, ly);
    text(ctx, `Fuel ${def.fuel}% · Hopper ${def.sprayTank}% · ${Math.floor(def.timeLimit / 60)} min`,
      x + 22, y + h - 24, 15, badgeColor, 'left', 700);
  });

  const blink = Math.sin(time * 3.2) > -0.35;
  if (blink) {
    text(ctx, 'ENTER — start engine and fly', VIEW_W / 2, 686, 22, '#fff3da', 'center', 800);
  }
  text(ctx, 'W/S throttle · Arrows pitch & bank · Space spray · C camera · H help',
    VIEW_W / 2, 400, 16.5, 'rgba(255,247,232,0.9)', 'center', 600);
}

export function drawBriefing(ctx, mission) {
  panel(ctx, VIEW_W / 2 - 420, 120, 840, 430, 18);
  text(ctx, `SORTIE ${mission.def.number} — ${mission.def.title.toUpperCase()}`, VIEW_W / 2, 168, 34, '#ffd98a', 'center', 900);
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,247,232,0.94)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const words = mission.def.brief.split(' ');
  let line = '', ly = 206;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > 740) { ctx.fillText(line, VIEW_W / 2, ly); ly += 27; line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) ctx.fillText(line, VIEW_W / 2, ly);
  text(ctx, 'OBJECTIVES', VIEW_W / 2, ly + 58, 16, UI.accent, 'center', 800);
  mission.objectives.slice(0, 7).forEach((objective, i) => {
    text(ctx, `${i + 1}. ${objective.label}  (+${objective.points})`,
      VIEW_W / 2, ly + 90 + i * 27, 17, UI.ink, 'center', 600);
  });
  if (mission.objectives.length > 7) {
    text(ctx, `…and ${mission.objectives.length - 7} more`, VIEW_W / 2, ly + 90 + 7 * 27, 15, UI.dim, 'center', 600);
  }
  text(ctx, 'ENTER — roll out and take off', VIEW_W / 2, 516, 21, '#fff3da', 'center', 800);
}

export function drawDebrief(ctx, mission, totalScore) {
  panel(ctx, VIEW_W / 2 - 400, 74, 800, 560, 18);
  text(ctx, mission.success ? 'SORTIE COMPLETE' : 'SORTIE LOST', VIEW_W / 2, 122, 40,
    mission.success ? UI.good : UI.bad, 'center', 900);
  text(ctx, mission.success
    ? `${mission.def.title} — ${gradeForScore(mission.score, mission)}`
    : mission.failReason, VIEW_W / 2, 162, 18, 'rgba(255,247,232,0.92)', 'center', 600);
  let y = 206;
  for (const row of mission.breakdown) {
    text(ctx, row.label, VIEW_W / 2 - 350, y, 17, UI.ink, 'left', 600);
    if (row.note) text(ctx, row.note, VIEW_W / 2 + 120, y, 14.5, UI.dim, 'left', 600);
    text(ctx, `+${row.points}`, VIEW_W / 2 + 350, y, 17, '#ffd98a', 'right', 800);
    y += 30;
  }
  ctx.strokeStyle = UI.panelEdge; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(VIEW_W / 2 - 350, y + 4); ctx.lineTo(VIEW_W / 2 + 350, y + 4); ctx.stroke();
  text(ctx, 'SORTIE SCORE', VIEW_W / 2 - 350, y + 34, 19, UI.ink, 'left', 800);
  text(ctx, mission.score.toLocaleString('en-US'), VIEW_W / 2 + 350, y + 34, 26, '#ffd98a', 'right', 900);
  text(ctx, `Campaign total ${totalScore.toLocaleString('en-US')} · rings ${mission.ringsThreaded} · rows ${mission.rowsDusted} · fires ${mission.firesDoused}`,
    VIEW_W / 2, y + 72, 15.5, UI.dim, 'center', 600);
  text(ctx, mission.def.number < 3 && mission.success
    ? 'ENTER — next sortie      R — fly it again      ESC — title'
    : 'R — fly it again      ESC — title screen', VIEW_W / 2, 602, 19, '#fff3da', 'center', 800);
}

export function drawHelp(ctx) {
  panel(ctx, VIEW_W / 2 - 340, 110, 680, 500, 18);
  text(ctx, 'FLYING THE DUSTER', VIEW_W / 2, 152, 30, '#ffd98a', 'center', 900);
  CONTROL_LINES.forEach(([keys, what], i) => {
    text(ctx, keys, VIEW_W / 2 - 300, 206 + i * 36, 18, UI.accent, 'left', 800);
    text(ctx, what, VIEW_W / 2 - 60, 206 + i * 36, 17.5, UI.ink, 'left', 600);
  });
  text(ctx, 'Dust rows low (under 45 m) with Space held. Scoop the river low and fast to refill.',
    VIEW_W / 2, 516, 16, 'rgba(255,247,232,0.9)', 'center', 600);
  text(ctx, 'Land slow, gear down, aligned with the strip. H — close', VIEW_W / 2, 546, 16, UI.dim, 'center', 600);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(16,12,8,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 24, 54, '#fff3da', 'center', 900);
  text(ctx, 'P — resume      R — restart sortie      ESC — title', VIEW_W / 2, VIEW_H / 2 + 34, 19, UI.dim, 'center', 700);
}
