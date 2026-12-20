// Terraced valley heightfield: saffron terraces, winding river, runway pad,
// Amberford village, pine stands and the spray rows marked on the fields.
// One job: where the ground is, and what colour it wears.

import { RUNWAY, VILLAGE, TERRACE_COLORS, clamp, lerp, smoothstep, mulberry32, shadeColor } from './config.js';

// The river snakes down the valley floor; everything else keys off it.
export function riverCenterX(z) {
  return 150 * Math.sin(z * 0.0011) + 70 * Math.sin(z * 0.0027 + 1.3);
}
export function riverHalfWidth() { return 46; }

function terraceHeight(x, z) {
  const d = Math.abs(x - riverCenterX(z));
  const rise = Math.pow(Math.max(0, d - 110) / 950, 1.32) * 300;
  const step = 13;
  const level = Math.floor(rise / step);
  const frac = (rise - level * step) / step;
  // Flat treads with a steep riser near the edge of each terrace.
  const stepped = level * step + step * smoothstep(0.72, 1.0, frac);
  const undulation = (Math.sin(x * 0.004 + z * 0.0021) + Math.sin(z * 0.0053 - x * 0.0017)) * 3.2 * smoothstep(150, 700, d);
  const far = smoothstep(1500, 2600, Math.hypot(x, z)) * 190;
  return 26 + stepped + undulation + far;
}

export function groundHeight(x, z) {
  let h = terraceHeight(x, z);
  // Carve the river channel.
  const dRiver = Math.abs(x - riverCenterX(z));
  const channel = smoothstep(95, 30, dRiver);
  h = lerp(h, 9, channel * 0.92);
  // Flatten the runway pad and its apron.
  const dxRun = Math.abs(x - RUNWAY.x);
  const dzRun = z < RUNWAY.zFar ? RUNWAY.zFar - z : z > RUNWAY.zNear ? z - RUNWAY.zNear : 0;
  const pad = smoothstep(150, 55, Math.hypot(Math.max(0, dxRun - RUNWAY.halfWidth), dzRun));
  h = lerp(h, RUNWAY.elevation, pad);
  // Flatten the village bench.
  const dVillage = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  h = lerp(h, VILLAGE.elevation, smoothstep(260, 120, dVillage));
  return h;
}

export function isOnRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && z >= RUNWAY.zFar && z <= RUNWAY.zNear;
}
export function isOverRiver(x, z) {
  return Math.abs(x - riverCenterX(z)) < riverHalfWidth();
}

// Colour for one terrain quad, from its centre height and terrace level.
export function terrainColor(x, z, h, light) {
  const dRiver = Math.abs(x - riverCenterX(z));
  if (isOnRunway(x, z)) return shadeColor('#4c4a48', light.ambient);
  if (dRiver < riverHalfWidth()) return shadeColor('#2e7fa8', light.ambient + 0.08);
  if (dRiver < riverHalfWidth() + 26) return shadeColor('#d8c08a', light.ambient);
  if (h > 300) return shadeColor('#eef2f4', light.ambient);
  if (h > 252) return shadeColor('#9a8d80', light.ambient);
  const level = Math.floor(Math.max(0, h - 26) / 13);
  const checker = ((Math.floor(x / 170) + Math.floor(z / 170)) % 2 + 2) % 2;
  const base = TERRACE_COLORS[level % TERRACE_COLORS.length];
  const slopeShade = (checker ? 1.045 : 0.955) * (0.96 + 0.04 * Math.sin(x * 0.01 + z * 0.013));
  return shadeColor(base, light.ambient * slopeShade);
}

// --- Static scenery, placed once with a fixed seed -------------------------

function scatterTrees() {
  const rand = mulberry32(20261220);
  const trees = [];
  for (let i = 0; i < 900 && trees.length < 420; i++) {
    const x = (rand() * 2 - 1) * 1900;
    const z = (rand() * 2 - 1) * 2100;
    const h = groundHeight(x, z);
    if (h < 34 || h > 250) continue;
    if (Math.abs(x - riverCenterX(z)) < 90) continue;
    if (Math.abs(x - RUNWAY.x) < 120 && z > RUNWAY.zFar - 160 && z < RUNWAY.zNear + 160) continue;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 170) continue;
    trees.push({ x, z, h, size: 7 + rand() * 7, tone: rand() });
  }
  return trees;
}

function buildVillage() {
  const rand = mulberry32(77123);
  const houses = [];
  for (let i = 0; i < 26; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 25 + rand() * 130;
    const x = VILLAGE.x + Math.cos(angle) * dist;
    const z = VILLAGE.z + Math.sin(angle) * dist * 0.8;
    houses.push({
      x, z, h: groundHeight(x, z),
      w: 12 + rand() * 10, d: 10 + rand() * 8, tall: 6 + rand() * 5,
      roof: ['#b5563c', '#96503a', '#c46a44', '#7a4a52'][i % 4],
      wall: ['#f0e2c8', '#e8d4b0', '#f4ecd8', '#e0c9a4'][i % 4],
      yaw: rand() * Math.PI,
    });
  }
  return houses;
}

function buildClouds() {
  const rand = mulberry32(4451);
  const clouds = [];
  for (let i = 0; i < 34; i++) {
    clouds.push({
      x: (rand() * 2 - 1) * 2800, z: (rand() * 2 - 1) * 2800,
      y: 430 + rand() * 190, scale: 130 + rand() * 220, puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  return clouds;
}

export const TREES = scatterTrees();
export const HOUSES = buildVillage();
export const CLOUDS = buildClouds();

// Spray rows: long marked strips on the terraces the duster must dust.
export const SPRAY_ROWS = [
  { id: 'row-a', label: 'Terrace Row A', x: 430, z: 420, heading: 0.12, length: 520, width: 44 },
  { id: 'row-b', label: 'Terrace Row B', x: 640, z: -60, heading: -0.08, length: 560, width: 44 },
  { id: 'row-c', label: 'Terrace Row C', x: -880, z: 260, heading: 0.2, length: 500, width: 44 },
  { id: 'row-d', label: 'Terrace Row D', x: 350, z: -720, heading: 0.05, length: 540, width: 44 },
  { id: 'row-e', label: 'Terrace Row E', x: -760, z: -640, heading: -0.15, length: 480, width: 44 },
  { id: 'row-f', label: 'Terrace Row F', x: 860, z: 640, heading: 0.3, length: 460, width: 44 },
];
for (const row of SPRAY_ROWS) row.elevation = groundHeight(row.x, row.z);

// Field fires for the river-scoop sortie: smoke columns over dry stubble.
export const FIRE_SITES = [
  { id: 'fire-1', label: 'Stubble fire, east bench', x: 520, z: 560 },
  { id: 'fire-2', label: 'Stubble fire, Amberford', x: 700, z: -320 },
  { id: 'fire-3', label: 'Stubble fire, west terraces', x: -940, z: -180 },
  { id: 'fire-4', label: 'Stubble fire, south fields', x: 300, z: -980 },
];
for (const fire of FIRE_SITES) fire.elevation = groundHeight(fire.x, fire.z);

export function distanceToRow(row, x, z) {
  const fx = Math.sin(row.heading), fz = -Math.cos(row.heading);
  const rx = x - row.x, rz = z - row.z;
  const along = clamp(rx * fx + rz * fz, -row.length / 2, row.length / 2);
  const px = row.x + fx * along, pz = row.z + fz * along;
  return Math.hypot(x - px, z - pz);
}
