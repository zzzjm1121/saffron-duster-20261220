// Saffron Duster — shared constants, palette and small math helpers.
// One job: numbers every other module agrees on.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_RADIUS = 2600;      // metres from valley centre before soft turn-back
export const GRAVITY = 9.81;
export const KNOTS = 1.94384;          // m/s -> knots for the HUD
export const FEET = 3.28084;           // metres -> feet for the HUD

export const AIRCRAFT = {
  name: 'Saffron Duster',
  maxSpeed: 72,          // m/s at full throttle, level
  cruiseSpeed: 46,
  stallSpeed: 21,        // below this the wing lets go
  rotateSpeed: 24,
  maxPitch: 0.62,        // rad
  maxRoll: 1.05,         // rad
  turnRate: 0.85,        // rad/s at full bank, scaled by speed
  fuelCapacity: 100,     // percent units
  fuelBurn: 0.55,        // per second at full throttle
  sprayCapacity: 100,
  sprayRate: 7.5,        // tank units per second while spraying
  scoopRate: 26,         // tank units per second while scooping the river
};

export const RUNWAY = {
  x: -560, zNear: 380, zFar: -430, halfWidth: 26, elevation: 42,
  heading: 0,            // 0 = north (-Z); threshold at zNear, roll toward zFar
  name: 'Terrace Strip 36',
};

export const VILLAGE = { x: 560, z: -120, elevation: 58, name: 'Amberford' };

// Dawn / noon / dusk lighting rigs, lerped by mission time of day (0..1).
export const LIGHT_RIGS = [
  { at: 0.00, skyTop: '#2e4a7a', skyMid: '#e8906a', skyLow: '#ffd9a0', fog: '#f2c491', sun: '#fff0c8', sunElev: 0.10, ambient: 0.82, hill: '#8a6a4a' },
  { at: 0.35, skyTop: '#3d7ac2', skyMid: '#9fd0ee', skyLow: '#eaf6ff', fog: '#cfe6f2', sun: '#fffbe8', sunElev: 0.85, ambient: 1.05, hill: '#6f8f5a' },
  { at: 0.78, skyTop: '#46549c', skyMid: '#e07a52', skyLow: '#ffc98a', fog: '#e8b184', sun: '#ffd9a8', sunElev: 0.16, ambient: 0.86, hill: '#7a5c44' },
  { at: 1.00, skyTop: '#1d2a52', skyMid: '#7a4a6e', skyLow: '#e08a5a', fog: '#9a7080', sun: '#ffb37a', sunElev: 0.02, ambient: 0.62, hill: '#4a3c3c' },
];

export const TERRACE_COLORS = ['#d9a441', '#e8bc55', '#8fae4e', '#c98f3a', '#6f9a52', '#e2c46a', '#a8b45c', '#d4883c'];
export const UI = {
  ink: '#fff7e8', dim: 'rgba(255,247,232,0.72)', panel: 'rgba(24,20,16,0.55)',
  panelEdge: 'rgba(255,214,150,0.45)', accent: '#ffb84d', good: '#8fe388',
  warn: '#ffd34d', bad: '#ff6a5a', cyan: '#7fe0e8',
};

export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrapAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const deg = (rad) => rad * 180 / Math.PI;
export const headingDeg = (rad) => ((deg(rad) % 360) + 360) % 360;

// Deterministic PRNG so the valley, trees and clouds are the same every flight.
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mixColor(hexA, hexB, t) {
  const a = hexToRgb(hexA), b = hexToRgb(hexB);
  return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
}
export function shadeColor(hex, factor) {
  const c = hexToRgb(hex);
  return `rgb(${clamp(Math.round(c[0] * factor), 0, 255)},${clamp(Math.round(c[1] * factor), 0, 255)},${clamp(Math.round(c[2] * factor), 0, 255)})`;
}

// Interpolate the lighting rig for a time of day in 0..1 (dawn -> dusk).
export function lightAt(timeOfDay) {
  const t = clamp(timeOfDay, 0, 1);
  let a = LIGHT_RIGS[0], b = LIGHT_RIGS[LIGHT_RIGS.length - 1];
  for (let i = 0; i < LIGHT_RIGS.length - 1; i++) {
    if (t >= LIGHT_RIGS[i].at && t <= LIGHT_RIGS[i + 1].at) { a = LIGHT_RIGS[i]; b = LIGHT_RIGS[i + 1]; break; }
  }
  const f = b.at === a.at ? 0 : (t - a.at) / (b.at - a.at);
  return {
    skyTop: mixColor(a.skyTop, b.skyTop, f), skyMid: mixColor(a.skyMid, b.skyMid, f),
    skyLow: mixColor(a.skyLow, b.skyLow, f), fog: mixColor(a.fog, b.fog, f),
    sun: mixColor(a.sun, b.sun, f), sunElev: lerp(a.sunElev, b.sunElev, f),
    ambient: lerp(a.ambient, b.ambient, f), hill: mixColor(a.hill, b.hill, f),
  };
}
