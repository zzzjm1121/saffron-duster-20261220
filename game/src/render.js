// Software 3D renderer on a 2D canvas: gradient sky, snow peaks, terraced
// valley, river, runway, village, rings, spray plume and the biplane herself,
// painter-sorted back to front. Chase and cockpit cameras share one projector.
// One job: draw the world the pilot flies through.

import { VIEW_W, VIEW_H, RUNWAY, VILLAGE, clamp, lerp, lightAt, shadeColor, mulberry32 } from './config.js';
import { groundHeight, terrainColor, riverCenterX, TREES, HOUSES, CLOUDS, SPRAY_ROWS, FIRE_SITES } from './terrain.js';
import { buildAirframe, localToWorld } from './aircraft.js';

const FOCAL = 640;
const rgbCache = new Map();
function parseRgb(color) {
  if (rgbCache.has(color)) return rgbCache.get(color);
  let rgb = [200, 200, 200];
  if (color.startsWith('#')) {
    const n = parseInt(color.slice(1), 16);
    rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } else {
    const m = color.match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
    if (m) rgb = [+m[1], +m[2], +m[3]];
  }
  rgbCache.set(color, rgb);
  return rgb;
}
function fogged(color, fogRgb, dist) {
  const t = clamp((dist - 650) / 2100, 0, 0.82);
  if (t <= 0.01) return color;
  const c = parseRgb(color);
  return `rgb(${Math.round(lerp(c[0], fogRgb[0], t))},${Math.round(lerp(c[1], fogRgb[1], t))},${Math.round(lerp(c[2], fogRgb[2], t))})`;
}

// Camera projector: world point -> screen point + depth, or null if behind.
export function makeProjector(camera) {
  const ch = Math.cos(camera.heading), sh = Math.sin(camera.heading);
  const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
  const cr = Math.cos(camera.roll), sr = Math.sin(camera.roll);
  return function project(x, y, z) {
    const dx = x - camera.x, dy = y - camera.y, dz = z - camera.z;
    const cx = dx * ch + dz * sh;
    let cz = dx * sh - dz * ch;
    const cy = dy * cp - cz * sp;
    cz = dy * sp + cz * cp;
    if (cz < 2.2) return null;
    const rx = cx * cr - cy * sr;
    const ry = cx * sr + cy * cr;
    return { x: VIEW_W / 2 + (rx / cz) * FOCAL, y: VIEW_H / 2 - (ry / cz) * FOCAL, depth: cz, scale: FOCAL / cz };
  };
}

function drawSky(ctx, camera, light, timeOfDay, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, light.skyTop);
  grad.addColorStop(0.52, light.skyMid);
  grad.addColorStop(0.78, light.skyLow);
  grad.addColorStop(1, light.fog);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Stars prick through as dusk deepens.
  if (timeOfDay > 0.82) {
    const rand = mulberry32(991);
    ctx.fillStyle = `rgba(255,250,235,${clamp((timeOfDay - 0.82) * 3.4, 0, 0.85)})`;
    for (let i = 0; i < 130; i++) {
      const sx = rand() * VIEW_W, sy = rand() * VIEW_H * 0.45;
      ctx.fillRect(sx, sy, rand() > 0.85 ? 2.4 : 1.4, rand() > 0.85 ? 2.4 : 1.4);
    }
  }

  // Sun: rises in the east at dawn, sets in the west at dusk.
  const sunAz = lerp(Math.PI / 2, -Math.PI / 2, timeOfDay);
  const elev = 0.06 + light.sunElev * 0.75;
  const project = makeProjector(camera);
  const sunPos = project(
    camera.x + Math.sin(sunAz) * Math.cos(elev) * 6000,
    camera.y + Math.sin(elev) * 6000,
    camera.z - Math.cos(sunAz) * Math.cos(elev) * 6000,
  );
  if (sunPos) {
    const glow = ctx.createRadialGradient(sunPos.x, sunPos.y, 4, sunPos.x, sunPos.y, 260);
    glow.addColorStop(0, light.sun);
    glow.addColorStop(0.16, 'rgba(255,214,150,0.55)');
    glow.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunPos.x - 270, sunPos.y - 270, 540, 540);
    ctx.fillStyle = light.sun;
    ctx.beginPath(); ctx.arc(sunPos.x, sunPos.y, 30, 0, Math.PI * 2); ctx.fill();
  }
  void time;
}

// Distant snow peaks ringing the valley, drawn as a silhouette strip.
function drawPeaks(ctx, camera, light) {
  const project = makeProjector({ ...camera, y: 0 });
  const rand = mulberry32(31337);
  const peaks = [];
  for (let i = 0; i < 46; i++) {
    const angle = (i / 46) * Math.PI * 2;
    peaks.push({ angle, height: 430 + rand() * 380, snow: 0.55 + rand() * 0.3 });
  }
  const baseY = camera.y - 60;
  for (let i = 0; i < peaks.length; i++) {
    const a = peaks[i], b = peaks[(i + 1) % peaks.length];
    const pt = (p, h) => project(camera.x + Math.sin(p.angle) * 5600, h, camera.z - Math.cos(p.angle) * 5600);
    const aTop = pt(a, a.height), bTop = pt(b, b.height);
    const aBase = pt(a, baseY), bBase = pt(b, baseY);
    if (!aTop || !bTop || !aBase || !bBase) continue;
    if (aTop.x < -500 && bTop.x < -500) continue;
    if (aTop.x > VIEW_W + 500 && bTop.x > VIEW_W + 500) continue;
    ctx.fillStyle = fogged(shadeColor('#5d6d8a', light.ambient), parseRgb(light.fog), 3300);
    ctx.beginPath();
    ctx.moveTo(aBase.x, aBase.y); ctx.lineTo(aTop.x, aTop.y);
    ctx.lineTo(bTop.x, bTop.y); ctx.lineTo(bBase.x, bBase.y);
    ctx.closePath(); ctx.fill();
    // Snow cap on the taller summits only.
    if (Math.max(a.height, b.height) > 640) {
      const midX = (aTop.x + bTop.x) / 2, midY = Math.min(aTop.y, bTop.y);
      ctx.fillStyle = fogged(shadeColor('#e8eef4', light.ambient), parseRgb(light.fog), 2600);
      ctx.beginPath();
      ctx.moveTo(aTop.x, aTop.y); ctx.lineTo(bTop.x, bTop.y);
      ctx.lineTo(midX, midY + 24); ctx.closePath(); ctx.fill();
    }
  }
}

function drawClouds(ctx, project, light, time) {
  const fogRgb = parseRgb(light.fog);
  const sorted = CLOUDS
    .map((c) => ({ c, p: project(c.x + Math.sin(time * 0.01 + c.seed) * 30, c.y, c.z) }))
    .filter((e) => e.p && e.p.depth < 5200)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of sorted) {
    const rand = mulberry32(Math.floor(c.seed * 1000));
    const base = fogged(shadeColor('#ffffff', 0.72 + light.ambient * 0.3), fogRgb, p.depth * 0.7);
    ctx.fillStyle = base;
    ctx.globalAlpha = clamp(0.95 - p.depth / 5200, 0.18, 0.6);
    for (let i = 0; i < c.puffs; i++) {
      const ox = (rand() - 0.5) * c.scale * 1.7 * p.scale;
      const oy = (rand() - 0.5) * c.scale * 0.32 * p.scale;
      const r = c.scale * (0.32 + rand() * 0.3) * p.scale;
      ctx.beginPath(); ctx.ellipse(p.x + ox, p.y + oy, r, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// Collect one frame's polygons, then paint far to near.
class Painter {
  constructor() { this.items = []; }
  poly(pts, color, alpha = 1) {
    if (pts.some((p) => !p)) return;
    const depth = pts.reduce((s, p) => s + p.depth, 0) / pts.length;
    if (depth > 4200) return;
    this.items.push({ kind: 'poly', pts, color, alpha, depth });
  }
  line(a, b, color, width, alpha = 1) {
    if (!a || !b) return;
    this.items.push({ kind: 'line', a, b, color, width, alpha, depth: (a.depth + b.depth) / 2 });
  }
  circle(p, radius, color, alpha = 1) {
    if (!p) return;
    this.items.push({ kind: 'circle', p, radius, color, alpha, depth: p.depth });
  }
  text(p, str, color, size) {
    if (!p) return;
    this.items.push({ kind: 'text', p, str, color, size, depth: p.depth });
  }
  flush(ctx) {
    this.items.sort((a, b) => b.depth - a.depth);
    for (const item of this.items) {
      ctx.globalAlpha = item.alpha ?? 1;
      if (item.kind === 'poly') {
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.moveTo(item.pts[0].x, item.pts[0].y);
        for (let i = 1; i < item.pts.length; i++) ctx.lineTo(item.pts[i].x, item.pts[i].y);
        ctx.closePath(); ctx.fill();
      } else if (item.kind === 'line') {
        ctx.strokeStyle = item.color;
        ctx.lineWidth = Math.max(1, item.width * item.a.scale);
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(item.a.x, item.a.y); ctx.lineTo(item.b.x, item.b.y); ctx.stroke();
      } else if (item.kind === 'circle') {
        ctx.fillStyle = item.color;
        ctx.beginPath(); ctx.arc(item.p.x, item.p.y, Math.max(0.6, item.radius * item.p.scale), 0, Math.PI * 2); ctx.fill();
      } else if (item.kind === 'text') {
        ctx.fillStyle = item.color;
        ctx.font = `700 ${clamp(item.size * item.p.scale, 9, item.size * 3.1)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(item.str, item.p.x, item.p.y);
      }
    }
    ctx.globalAlpha = 1;
    this.items.length = 0;
  }
}

function collectTerrain(painter, project, camera, light) {
  const fogRgb = parseRgb(light.fog);
  const step = 44, extent = 1420;
  const cx = Math.round(camera.x / step) * step;
  const cz = Math.round(camera.z / step) * step;
  for (let gx = cx - extent; gx < cx + extent; gx += step) {
    for (let gz = cz - extent; gz < cz + extent; gz += step) {
      const mx = gx + step / 2, mz = gz + step / 2;
      const dist = Math.hypot(mx - camera.x, mz - camera.z);
      if (dist > extent) continue;
      const corners = [
        [gx, gz], [gx + step, gz], [gx + step, gz + step], [gx, gz + step],
      ].map(([x, z]) => project(x, groundHeight(x, z), z));
      if (corners.some((p) => !p)) continue;
      if (corners.every((p) => p.x < -80 || p.x > VIEW_W + 80 || p.y < -80 || p.y > VIEW_H + 80)) continue;
      const h = groundHeight(mx, mz);
      painter.poly(corners, fogged(terrainColor(mx, mz, h, light), fogRgb, dist));
    }
  }
  // River sparkle: bright dashes drifting downstream.
  for (let z = cz - 1400; z < cz + 1400; z += 90) {
    const x = riverCenterX(z);
    if (Math.hypot(x - camera.x, z - camera.z) > 1500) continue;
    const a = project(x - 12, 10.5, z), b = project(x + 16, 10.5, z + 42);
    painter.line(a, b, 'rgba(210,240,255,0.5)', 2.2);
  }
}

function collectRunway(painter, project, light, time) {
  const fogRgb = parseRgb(light.fog);
  const y = RUNWAY.elevation + 0.35;
  const x0 = RUNWAY.x - RUNWAY.halfWidth, x1 = RUNWAY.x + RUNWAY.halfWidth;
  const dist = Math.hypot(RUNWAY.x - 0, 0);
  void dist;
  painter.poly([
    project(x0, y, RUNWAY.zFar), project(x1, y, RUNWAY.zFar),
    project(x1, y, RUNWAY.zNear), project(x0, y, RUNWAY.zNear),
  ], fogged(shadeColor('#55524e', light.ambient), fogRgb, 700));
  // Threshold piano keys at both ends.
  for (const zEnd of [RUNWAY.zNear - 14, RUNWAY.zFar + 14]) {
    for (let i = -2; i <= 2; i++) {
      const bx = RUNWAY.x + i * 9;
      painter.poly([
        project(bx - 2.6, y + 0.1, zEnd - 16), project(bx + 2.6, y + 0.1, zEnd - 16),
        project(bx + 2.6, y + 0.1, zEnd + 16), project(bx - 2.6, y + 0.1, zEnd + 16),
      ], 'rgba(248,244,230,0.92)');
    }
  }
  // Centreline dashes and edge lines.
  for (let z = RUNWAY.zFar + 60; z < RUNWAY.zNear - 40; z += 64) {
    painter.poly([
      project(RUNWAY.x - 1.1, y + 0.1, z), project(RUNWAY.x + 1.1, y + 0.1, z),
      project(RUNWAY.x + 1.1, y + 0.1, z + 34), project(RUNWAY.x - 1.1, y + 0.1, z + 34),
    ], 'rgba(248,244,230,0.85)');
  }
  for (const side of [-1, 1]) {
    painter.line(project(RUNWAY.x + side * (RUNWAY.halfWidth - 2), y + 0.1, RUNWAY.zFar),
      project(RUNWAY.x + side * (RUNWAY.halfWidth - 2), y + 0.1, RUNWAY.zNear), 'rgba(255,214,120,0.8)', 1.6);
    for (let z = RUNWAY.zFar + 30; z < RUNWAY.zNear; z += 110) {
      painter.circle(project(RUNWAY.x + side * (RUNWAY.halfWidth + 3), y + 1.2, z), 0.85, '#ffd98a');
    }
  }
  painter.text(project(RUNWAY.x, y + 0.4, RUNWAY.zNear - 78), '36', 'rgba(248,244,230,0.95)', 26);
  // Apron, hangar, fuel drums and the windsock.
  const apronY = RUNWAY.elevation + 0.3;
  painter.poly([
    project(RUNWAY.x - 120, apronY, 120), project(RUNWAY.x - 40, apronY, 120),
    project(RUNWAY.x - 40, apronY, 300), project(RUNWAY.x - 120, apronY, 300),
  ], fogged(shadeColor('#8a7a62', light.ambient), fogRgb, 800));
  collectBox(painter, project, RUNWAY.x - 92, apronY, 205, 44, 15, 58, '#7a4a38', '#5d6d72', light);
  for (let i = 0; i < 5; i++) {
    painter.circle(project(RUNWAY.x - 52 + i * 4.5, apronY + 2.2, 285), 1.7, i % 2 ? '#b5563c' : '#1f6f6b');
  }
  const sockX = RUNWAY.x + 52, sockZ = 300, sockBase = groundHeight(sockX, sockZ);
  painter.line(project(sockX, sockBase, sockZ), project(sockX, sockBase + 13, sockZ), '#e8e2d4', 0.5);
  const flap = Math.sin(time * 5.2) * 1.6;
  painter.poly([
    project(sockX, sockBase + 13, sockZ), project(sockX + 9, sockBase + 12 + flap * 0.3, sockZ + 2),
    project(sockX + 9, sockBase + 10.4 + flap * 0.3, sockZ + 2), project(sockX, sockBase + 11, sockZ),
  ], '#ff7a3c');
  painter.text(project(RUNWAY.x - 80, apronY + 19, 205), 'AMBERFORD AERO CLUB', 'rgba(255,240,214,0.9)', 7);
}

function collectBox(painter, project, cx, baseY, cz, w, h, d, wall, roof, light) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = baseY + h;
  painter.poly([project(x0, baseY, z1), project(x1, baseY, z1), project(x1, y1, z1), project(x0, y1, z1)], shadeColor(wall, light.ambient * 0.82));
  painter.poly([project(x1, baseY, z0), project(x1, baseY, z1), project(x1, y1, z1), project(x1, y1, z0)], shadeColor(wall, light.ambient * 0.95));
  painter.poly([project(x0, baseY, z0), project(x0, baseY, z1), project(x0, y1, z1), project(x0, y1, z0)], shadeColor(wall, light.ambient * 0.7));
  painter.poly([project(x0, y1, z0), project(x1, y1, z0), project(x1, y1, z1), project(x0, y1, z1)], shadeColor(roof, light.ambient));
}

function collectVillageAndTrees(painter, project, camera, light, timeOfDay) {
  const fogRgb = parseRgb(light.fog);
  for (const house of HOUSES) {
    const dist = Math.hypot(house.x - camera.x, house.z - camera.z);
    if (dist > 1700) continue;
    const cos = Math.cos(house.yaw), sin = Math.sin(house.yaw);
    const corner = (lx, ly, lz) => project(
      house.x + lx * cos + lz * sin, house.h + ly, house.z - lx * sin + lz * cos);
    const w = house.w / 2, d = house.d / 2, h = house.tall;
    painter.poly([corner(-w, 0, d), corner(w, 0, d), corner(w, h, d), corner(-w, h, d)],
      fogged(shadeColor(house.wall, light.ambient * 0.9), fogRgb, dist));
    painter.poly([corner(w, 0, -d), corner(w, 0, d), corner(w, h, d), corner(w, h, -d)],
      fogged(shadeColor(house.wall, light.ambient * 0.76), fogRgb, dist));
    // Pitched roof.
    painter.poly([corner(-w - 1, h, -d - 1), corner(0, h + h * 0.55, -d - 1), corner(0, h + h * 0.55, d + 1), corner(-w - 1, h, d + 1)],
      fogged(shadeColor(house.roof, light.ambient * 0.92), fogRgb, dist));
    painter.poly([corner(0, h + h * 0.55, -d - 1), corner(w + 1, h, -d - 1), corner(w + 1, h, d + 1), corner(0, h + h * 0.55, d + 1)],
      fogged(shadeColor(house.roof, light.ambient * 1.05), fogRgb, dist));
    // Windows glow as the light fades.
    if (timeOfDay > 0.62) {
      painter.circle(corner(0, h * 0.5, d + 0.2), 1.15, '#ffd98a');
    }
  }
  // Church spire marks Amberford from the air.
  const churchY = groundHeight(VILLAGE.x + 40, VILLAGE.z - 60);
  collectBox(painter, project, VILLAGE.x + 40, churchY, VILLAGE.z - 60, 16, 13, 30, '#f0e6d2', '#6e4a52', light);
  painter.poly([
    project(VILLAGE.x + 34, churchY + 13, VILLAGE.z - 66), project(VILLAGE.x + 46, churchY + 13, VILLAGE.z - 66),
    project(VILLAGE.x + 40, churchY + 34, VILLAGE.z - 60),
  ], shadeColor('#4a5a6e', light.ambient));

  for (const tree of TREES) {
    const dist = Math.hypot(tree.x - camera.x, tree.z - camera.z);
    if (dist > 1500) continue;
    const top = project(tree.x, tree.h + tree.size * 1.9, tree.z);
    const left = project(tree.x - tree.size * 0.42, tree.h + tree.size * 0.35, tree.z);
    const right = project(tree.x + tree.size * 0.42, tree.h + tree.size * 0.35, tree.z);
    const midL = project(tree.x - tree.size * 0.3, tree.h + tree.size * 1.05, tree.z);
    const midR = project(tree.x + tree.size * 0.3, tree.h + tree.size * 1.05, tree.z);
    const green = fogged(shadeColor(tree.tone > 0.5 ? '#3f6e3a' : '#2f5c34', light.ambient), fogRgb, dist);
    painter.poly([left, right, top], green);
    painter.poly([midL, midR, top], fogged(shadeColor('#4a7d42', light.ambient), fogRgb, dist));
    painter.line(project(tree.x, tree.h, tree.z), project(tree.x, tree.h + tree.size * 0.5, tree.z), '#5a4230', 0.5);
  }
}

// Marked spray rows glow gently; the current one pulses with corner flags.
function collectSprayRows(painter, project, mission, time) {
  for (const row of SPRAY_ROWS) {
    const objective = mission?.objectives.find((o) => o.type === 'spray' && o.row === row);
    const isCurrent = objective && mission.objectives[mission.current] === objective;
    const done = objective?.done;
    const fx = Math.sin(row.heading), fz = -Math.cos(row.heading);
    const rx = Math.cos(row.heading), rz = Math.sin(row.heading);
    const corner = (along, side) => {
      const x = row.x + fx * along + rx * side;
      const z = row.z + fz * along + rz * side;
      return project(x, groundHeight(x, z) + 1.4, z);
    };
    const hl = row.length / 2, hw = row.width / 2;
    const pulse = isCurrent ? 0.34 + Math.sin(time * 4) * 0.12 : 0.16;
    painter.poly(
      [corner(-hl, -hw), corner(hl, -hw), corner(hl, hw), corner(-hl, hw)],
      done ? 'rgba(120,220,140,0.30)' : `rgba(255,214,90,${pulse})`,
    );
    // Crop lines inside the row so coverage reads from altitude.
    for (let s = -hw + 7; s < hw; s += 8) {
      painter.line(corner(-hl, s), corner(hl, s), done ? 'rgba(160,240,170,0.5)' : 'rgba(255,240,190,0.42)', 0.7);
    }
    for (const [along, side] of [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]]) {
      const x = row.x + fx * along + rx * side, z = row.z + fz * along + rz * side;
      const gy = groundHeight(x, z);
      painter.line(project(x, gy, z), project(x, gy + 9, z), '#f4ecd8', 0.35);
      painter.poly([project(x, gy + 9, z), project(x + 4.4, gy + 7.8, z), project(x, gy + 6.6, z)],
        done ? '#8fe388' : '#ffb84d');
    }
    if (isCurrent) painter.text(project(row.x, row.elevation + 34, row.z), row.label.toUpperCase(), 'rgba(255,226,160,0.95)', 9);
  }
}

// Stubble fires: flame cones and smoke columns that thin as they are doused.
function collectFires(painter, project, mission, time) {
  for (const site of FIRE_SITES) {
    const objective = mission?.objectives.find((o) => o.type === 'fire' && o.site === site);
    const strength = objective ? 1 - objective.doused / 100 : 1;
    if (strength <= 0.02) {
      painter.circle(project(site.x, site.elevation + 3, site.z), 9, 'rgba(70,64,58,0.55)');
      continue;
    }
    const flicker = 0.85 + Math.sin(time * 11 + site.x) * 0.15;
    painter.circle(project(site.x, site.elevation + 2, site.z), 13 * strength, 'rgba(60,44,34,0.6)');
    for (let i = 0; i < 5; i++) {
      const ox = Math.sin(i * 2.4 + time * 3) * 7;
      const oz = Math.cos(i * 1.9) * 7;
      const flameH = (13 + i * 2.2) * strength * flicker;
      painter.poly([
        project(site.x + ox - 4.6, site.elevation + 1, site.z + oz),
        project(site.x + ox + 4.6, site.elevation + 1, site.z + oz),
        project(site.x + ox, site.elevation + flameH, site.z + oz),
      ], i % 2 ? 'rgba(255,122,44,0.88)' : 'rgba(255,180,64,0.9)');
    }
    for (let i = 0; i < 7; i++) {
      const rise = ((time * 9 + i * 17) % 120);
      const drift = rise * 0.32;
      painter.circle(
        project(site.x + drift, site.elevation + 14 + rise, site.z + Math.sin(i * 3.1) * 5),
        (6 + rise * 0.16) * strength, `rgba(88,80,76,${0.34 * strength * (1 - rise / 140)})`,
      );
    }
    if (objective && mission.objectives[mission.current] === objective) {
      painter.text(project(site.x, site.elevation + 52, site.z), 'FIRE', 'rgba(255,190,120,0.95)', 10);
    }
  }
}

// Survey rings: gold torus hoops with chevrons, pulsing when they are next.
function collectRings(painter, project, mission, time) {
  if (!mission) return;
  let prev = { x: RUNWAY.x, y: 120, z: RUNWAY.zNear };
  mission.objectives.forEach((objective, index) => {
    if (objective.type !== 'ring') { prev = objective; return; }
    const isCurrent = index === mission.current;
    const done = objective.done;
    // Ring plane faces the incoming leg.
    let nx = objective.x - prev.x, nz = objective.z - prev.z;
    const len = Math.hypot(nx, nz) || 1; nx /= len; nz /= len;
    const rx = -nz, rz = nx;
    const radius = objective.radius * (isCurrent ? 1 + Math.sin(time * 3.4) * 0.045 : 1);
    const points = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      points.push(project(
        objective.x + rx * Math.cos(a) * radius,
        objective.y + Math.sin(a) * radius,
        objective.z + rz * Math.cos(a) * radius,
      ));
    }
    const color = done ? 'rgba(140,230,150,0.55)' : isCurrent ? 'rgba(255,196,64,0.98)' : 'rgba(255,226,160,0.5)';
    for (let i = 0; i < points.length - 1; i++) {
      painter.line(points[i], points[i + 1], color, isCurrent ? 1.5 : 0.9);
    }
    if (isCurrent) {
      const centre = project(objective.x, objective.y, objective.z);
      painter.circle(centre, 2.2, 'rgba(255,240,200,0.95)');
      painter.text(project(objective.x, objective.y + radius + 13, objective.z),
        objective.label.split('—')[0].trim().toUpperCase(), 'rgba(255,232,180,0.96)', 10);
      // Light column so the gate is findable across the valley.
      painter.line(project(objective.x, groundHeight(objective.x, objective.z), objective.z),
        project(objective.x, objective.y - radius, objective.z), 'rgba(255,214,120,0.35)', 1.1);
    }
    prev = objective;
  });
}

function collectParticles(painter, project, particles) {
  for (const p of particles) {
    const screen = project(p.x, p.y, p.z);
    if (!screen) continue;
    painter.circle(screen, p.size, p.color, clamp(p.alpha, 0, 1));
  }
}

function collectAircraft(painter, project, plane, time) {
  // Ground shadow first (it sorts with the terrain by depth).
  const groundY = groundHeight(plane.x, plane.z);
  const agl = plane.y - groundY;
  if (agl < 190) {
    const shadowPts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      shadowPts.push(project(
        plane.x + Math.cos(a) * 6.4 + agl * 0.14,
        groundY + 0.6,
        plane.z + Math.sin(a) * 4.6,
      ));
    }
    painter.poly(shadowPts, `rgba(30,26,20,${clamp(0.42 - agl / 520, 0.06, 0.42)})`);
  }
  const faces = buildAirframe({
    propAngle: plane.propAngle, gearDown: plane.gearDown, flap: plane.flaps,
    flex: plane.flex, aileron: clamp(plane.roll * 1.4, -1, 1),
    elevator: clamp(plane.pitch * 1.6, -1, 1), rudder: 0, scoopDown: plane.scoopDown,
  });
  for (const face of faces) {
    const pts = face.pts.map((p) => {
      const w = localToWorld(plane, p);
      return project(w.x, w.y, w.z);
    });
    painter.poly(pts, face.color, face.alpha ?? 1);
  }
  // Navigation lights blink on the wingtips.
  if (Math.sin(time * 4.4) > 0.55) {
    for (const [lx, color] of [[-5.8, '#ff5a4d'], [5.8, '#5aff7a']]) {
      const w = localToWorld(plane, [lx, 2.0, -0.8]);
      painter.circle(project(w.x, w.y, w.z), 0.34, color);
    }
  }
}

// Cockpit view: windscreen frame, upper wing overhead, lit instrument panel.
export function drawCockpit(ctx, plane, mission, time) {
  const panelY = VIEW_H - 196;
  // Upper wing overhead with a centre cutout, struts at the corners.
  ctx.fillStyle = '#c97e0a';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(VIEW_W, 0); ctx.lineTo(VIEW_W, 64);
  ctx.lineTo(880, 96); ctx.lineTo(760, 58); ctx.lineTo(520, 58); ctx.lineTo(400, 96); ctx.lineTo(0, 64);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(122,46,53,0.9)';
  ctx.fillRect(0, 60, VIEW_W, 7);
  ctx.strokeStyle = '#5d2329'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  for (const [x0, x1] of [[150, 250], [1130, 1030]]) {
    ctx.beginPath(); ctx.moveTo(x0, 66); ctx.lineTo(x1, panelY + 30); ctx.stroke();
  }
  // Nose and hopper ahead, prop arc ghosting at the edges.
  ctx.fillStyle = '#e8930c';
  ctx.beginPath();
  ctx.moveTo(520, panelY + 34); ctx.lineTo(760, panelY + 34);
  ctx.lineTo(700, panelY - 58); ctx.lineTo(580, panelY - 58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1f6f6b';
  ctx.fillRect(596, panelY - 66, 88, 16);
  ctx.strokeStyle = 'rgba(50,44,38,0.35)'; ctx.lineWidth = 26;
  ctx.beginPath(); ctx.arc(640, panelY - 92, 150, Math.PI * 0.72, Math.PI * 1.28); ctx.stroke();
  ctx.beginPath(); ctx.arc(640, panelY - 92, 150, -Math.PI * 0.28, Math.PI * 0.28); ctx.stroke();

  // Instrument panel.
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, VIEW_H);
  panelGrad.addColorStop(0, '#3a332b'); panelGrad.addColorStop(1, '#211d18');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(120, VIEW_H); ctx.lineTo(170, panelY + 26);
  ctx.quadraticCurveTo(640, panelY - 34, 1110, panelY + 26);
  ctx.lineTo(1160, VIEW_H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.5)'; ctx.lineWidth = 2.5; ctx.stroke();

  const gauge = (cx, cy, r, label, valueText, fraction, color) => {
    ctx.fillStyle = '#171410';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9b896'; ctx.lineWidth = 2.4; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = i % 5 === 0 ? '#f4ecd8' : 'rgba(244,236,216,0.55)';
      ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
      ctx.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      ctx.stroke();
    }
    const needle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = color; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needle) * r * 0.74, cy + Math.sin(needle) * r * 0.74); ctx.stroke();
    ctx.fillStyle = '#f4ecd8';
    ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(244,236,216,0.85)';
    ctx.fillText(label, cx, cy + r * 0.58);
    ctx.font = '800 17px system-ui, sans-serif'; ctx.fillStyle = '#ffd98a';
    ctx.fillText(valueText, cx, cy - r * 0.42);
  };

  const knots = plane.speed * 1.94384;
  const feet = Math.max(0, (plane.y - 42)) * 3.28084;
  gauge(330, panelY + 104, 62, 'AIRSPEED KT', `${Math.round(knots)}`, knots / 160, '#ffb84d');
  gauge(500, panelY + 96, 68, 'ALTIMETER FT', `${Math.round(feet)}`, (feet % 1000) / 1000, '#7fe0e8');
  // Attitude ball in the middle.
  const ax = 640, ay = panelY + 92, ar = 56;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, ay); ctx.rotate(-plane.roll);
  ctx.fillStyle = '#4a86c2'; ctx.fillRect(-ar, -ar + plane.pitch * 90, ar * 2, ar * 2);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(-ar, plane.pitch * 90, ar * 2, ar * 2);
  ctx.fillStyle = '#f4ecd8'; ctx.fillRect(-ar, plane.pitch * 90 - 1.6, ar * 2, 3.2);
  ctx.restore();
  ctx.strokeStyle = '#c9b896'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax - 34, ay); ctx.lineTo(ax - 10, ay); ctx.lineTo(ax, ay + 8);
  ctx.lineTo(ax + 10, ay); ctx.lineTo(ax + 34, ay); ctx.stroke();

  gauge(782, panelY + 96, 68, 'HEADING', `${String(Math.round(((plane.heading * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0')}°`,
    (((plane.heading * 180 / Math.PI) % 360) + 360) % 360 / 360, '#8fe388');
  gauge(952, panelY + 104, 62, 'FUEL %', `${Math.round(plane.fuel)}`, plane.fuel / 100,
    plane.fuel < 18 ? '#ff6a5a' : '#ffb84d');

  // Spray tank sight glass and warning lamps.
  ctx.fillStyle = '#171410'; ctx.fillRect(1052, panelY + 52, 34, 112);
  ctx.strokeStyle = '#c9b896'; ctx.lineWidth = 2; ctx.strokeRect(1052, panelY + 52, 34, 112);
  ctx.fillStyle = '#7fe0e8';
  const tankH = 106 * clamp(plane.sprayTank / 100, 0, 1);
  ctx.fillRect(1055, panelY + 161 - tankH, 28, tankH);
  ctx.fillStyle = 'rgba(244,236,216,0.9)'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('HOPPER', 1069, panelY + 44);
  const lamp = (x, label, on, color) => {
    ctx.fillStyle = on ? color : 'rgba(90,82,70,0.7)';
    ctx.beginPath(); ctx.arc(x, panelY + 34, 9, 0, Math.PI * 2); ctx.fill();
    if (on) { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(x - 3, panelY + 31, 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = 'rgba(244,236,216,0.85)'; ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(label, x, panelY + 58);
  };
  lamp(452, 'STALL', plane.stalled && Math.sin(time * 9) > -0.2, '#ff5a4d');
  lamp(532, 'GEAR', plane.gearDown > 0.9, '#8fe388');
  lamp(748, 'FUEL', plane.fuel < 18, '#ffb84d');
  lamp(828, 'SPRAY', plane.spraying, '#7fe0e8');

  // Yoke that leans with the stick.
  ctx.save();
  ctx.translate(640, VIEW_H - 26);
  ctx.rotate(plane.roll * 0.55);
  ctx.strokeStyle = '#2c2620'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, -34); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-72, -52); ctx.quadraticCurveTo(0, -18, 72, -52); ctx.stroke();
  ctx.fillStyle = '#7a2e35';
  ctx.beginPath(); ctx.arc(0, -30, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4ecd8'; ctx.font = '800 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('SD', 0, -25);
  ctx.restore();
  void mission;
}

// Full world render for one frame.
export function renderWorld(ctx, state) {
  const { plane, mission, camera, view, time, timeOfDay, particles } = state;
  const light = lightAt(timeOfDay);
  drawSky(ctx, camera, light, timeOfDay, time);
  drawPeaks(ctx, camera, light);
  const project = makeProjector(camera);
  drawClouds(ctx, project, light, time);
  const painter = new Painter();
  collectTerrain(painter, project, camera, light);
  collectRunway(painter, project, light, time);
  collectSprayRows(painter, project, mission, time);
  collectVillageAndTrees(painter, project, camera, light, timeOfDay);
  collectFires(painter, project, mission, time);
  collectRings(painter, project, mission, time);
  collectParticles(painter, project, particles);
  if (view === 'chase') collectAircraft(painter, project, plane, time);
  painter.flush(ctx);
  if (view === 'cockpit') drawCockpit(ctx, plane, mission, time);
}
