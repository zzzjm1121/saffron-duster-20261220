// The Saffron Duster herself: a crop-dusting biplane built from flat-shaded
// polygons in local space (x = right wing, y = up, z = tail-ward; nose at -z).
// One job: describe the airframe so the renderer can pose it at any attitude.

import { shadeColor } from './config.js';

const PAINT = {
  saffron: '#e8930c', cream: '#f7ead0', maroon: '#7a2e35', teal: '#1f6f6b',
  dark: '#33302c', tyre: '#242220', glass: '#9fd4e8', metal: '#8d9299',
};

// A box as six quad faces with per-face shading baked in.
function boxFaces(cx, cy, cz, w, h, d, color, group) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const f = (pts, shade) => ({ pts, color: shadeColor(color, shade), group });
  return [
    f([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 1.08), // top
    f([[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], 0.62), // belly
    f([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], 0.9),  // right
    f([[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], 0.78), // left
    f([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], 0.96), // nose face
    f([[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], 0.7),  // tail face
  ];
}

// A tapered fuselage segment between two stations.
function fuselageSegment(z0, z1, w0, h0, w1, h1, cy, color) {
  const ring = (z, w, h) => [[-w / 2, cy - h / 2, z], [w / 2, cy - h / 2, z], [w / 2, cy + h / 2, z], [-w / 2, cy + h / 2, z]];
  const a = ring(z0, w0, h0), b = ring(z1, w1, h1);
  const shades = [0.6, 0.92, 1.1, 0.8];
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    faces.push({ pts: [a[i], a[j], b[j], b[i]], color: shadeColor(color, shades[i]), group: 'fuselage' });
  }
  return faces;
}

// Wing panel with a slight dihedral kink at the root; flex bends the tips.
function wingPanel(span, chord, thick, cy, cz, color, flex, group) {
  const half = span / 2;
  const tipY = cy + 0.28 + flex;
  const faces = [];
  for (const side of [-1, 1]) {
    const root = [0, cy, cz], tip = [side * half, tipY, cz + 0.12];
    const c = chord / 2, t = thick / 2;
    const quad = (dy, shade) => ({
      pts: [
        [root[0], root[1] + dy, root[2] - c], [tip[0], tip[1] + dy, tip[2] - c * 0.82],
        [tip[0], tip[1] + dy, tip[2] + c * 0.82], [root[0], root[1] + dy, root[2] + c],
      ],
      color: shadeColor(color, shade), group,
    });
    faces.push(quad(t, 1.1), quad(-t, 0.58));
    // Leading edge strip in maroon so the wing reads at distance.
    faces.push({
      pts: [
        [root[0], root[1] - t, root[2] - c], [tip[0], tip[1] - t, tip[2] - c * 0.82],
        [tip[0], tip[1] + t, tip[2] - c * 0.82], [root[0], root[1] + t, root[2] - c],
      ],
      color: shadeColor(PAINT.maroon, 0.95), group,
    });
  }
  return faces;
}

// Build the whole airframe for one frame. `pose` carries the moving bits:
// propAngle, gearDown (0..1), flap (0..1), flex (metres of tip bend),
// aileron / elevator / rudder deflections for control-surface read.
export function buildAirframe(pose) {
  const faces = [];
  const add = (list) => faces.push(...list);

  // Fuselage: engine cowling, hopper tank, cockpit tub, tapering tail cone.
  add(fuselageSegment(-3.4, -2.2, 1.05, 1.25, 1.3, 1.5, 0.1, PAINT.maroon));
  add(fuselageSegment(-2.2, -0.6, 1.3, 1.5, 1.42, 1.62, 0.12, PAINT.saffron));
  add(fuselageSegment(-0.6, 1.1, 1.42, 1.62, 1.15, 1.35, 0.14, PAINT.saffron));
  add(fuselageSegment(1.1, 3.6, 1.15, 1.35, 0.42, 0.62, 0.3, PAINT.cream));
  // Cream cheatline along the hopper.
  add(boxFaces(0, -0.18, -0.4, 1.46, 0.3, 2.6, PAINT.cream, 'stripe'));
  // Spray hopper lid and filler cap on top, ahead of the cockpit.
  add(boxFaces(0, 0.98, -1.35, 0.9, 0.22, 1.1, PAINT.teal, 'hopper'));
  // Cockpit coaming, windscreen and the pilot's helmet.
  add(boxFaces(0, 0.82, 0.55, 0.98, 0.34, 1.25, PAINT.maroon, 'cockpit'));
  faces.push({
    pts: [[-0.42, 0.95, -0.05], [0.42, 0.95, -0.05], [0.36, 1.42, 0.34], [-0.36, 1.42, 0.34]],
    color: shadeColor(PAINT.glass, 1.05), group: 'glass', alpha: 0.75,
  });
  add(boxFaces(0, 1.18, 0.72, 0.44, 0.5, 0.44, '#f2f0e6', 'pilot'));
  add(boxFaces(0, 1.3, 0.5, 0.46, 0.2, 0.1, PAINT.dark, 'goggles'));

  // Biplane wings: staggered, upper wing on cabane struts.
  add(wingPanel(11.6, 1.75, 0.16, 1.72, -0.85, PAINT.saffron, pose.flex, 'upperWing'));
  add(wingPanel(10.4, 1.6, 0.15, -0.42, -0.35, PAINT.cream, pose.flex * 0.6, 'lowerWing'));
  // Sunburst roundels near the upper tips.
  for (const side of [-1, 1]) {
    add(boxFaces(side * 4.5, 1.86 + pose.flex * 0.8, -0.78, 1.15, 0.05, 1.15, PAINT.teal, 'roundel'));
    add(boxFaces(side * 4.5, 1.9 + pose.flex * 0.8, -0.78, 0.6, 0.05, 0.6, PAINT.cream, 'roundel'));
  }
  // Interplane and cabane struts.
  const strut = (x, y0, y1, z) => add(boxFaces(x, (y0 + y1) / 2, z, 0.09, Math.abs(y1 - y0), 0.09, PAINT.maroon, 'strut'));
  for (const side of [-1, 1]) {
    strut(side * 2.6, -0.35, 1.72, -1.35); strut(side * 2.6, -0.35, 1.72, -0.05);
    strut(side * 4.6, -0.3, 1.85, -1.3); strut(side * 4.6, -0.3, 1.85, -0.1);
    strut(side * 0.55, 0.85, 1.72, -1.2); strut(side * 0.55, 0.85, 1.72, -0.35);
  }
  // Ailerons that answer the stick.
  for (const side of [-1, 1]) {
    const droop = pose.aileron * side * 0.22;
    add(boxFaces(side * 4.9, -0.42 - droop, 0.62, 2.4, 0.09, 0.5, PAINT.saffron, 'aileron'));
  }
  // Flaps inboard on the lower wing.
  for (const side of [-1, 1]) {
    add(boxFaces(side * 1.35, -0.48 - pose.flap * 0.3, 0.58, 2.2, 0.09, 0.55, PAINT.maroon, 'flap'));
  }

  // Tail feathers: tailplane, elevators, fin and rudder.
  add(wingPanel(4.4, 1.15, 0.11, 0.52, 3.55, PAINT.saffron, 0, 'tailplane'));
  add(boxFaces(0, 0.46 - pose.elevator * 0.25, 4.35, 3.9, 0.09, 0.55, PAINT.cream, 'elevator'));
  faces.push({
    pts: [[0, 0.55, 3.1], [0, 1.85, 3.85], [0, 1.8, 4.45], [0, 0.55, 4.45]],
    color: shadeColor(PAINT.maroon, 0.95), group: 'fin', doubleSided: true,
  });
  faces.push({
    pts: [[pose.rudder * 0.3, 0.6, 4.45], [pose.rudder * 0.34, 1.78, 4.45], [pose.rudder * 0.4, 1.72, 5.05], [pose.rudder * 0.36, 0.62, 5.05]],
    color: shadeColor(PAINT.saffron, 1.0), group: 'rudder', doubleSided: true,
  });
  add(boxFaces(0, 1.35, 4.1, 0.08, 0.55, 0.55, PAINT.cream, 'finFlash'));

  // Fixed taildragger gear with spats; tucks a little when "retracted" for speed.
  const gearDrop = 0.55 + pose.gearDown * 0.75;
  for (const side of [-1, 1]) {
    add(boxFaces(side * 1.05, -0.55 - gearDrop / 2, -0.9, 0.12, gearDrop, 0.12, PAINT.metal, 'gearLeg'));
    add(boxFaces(side * 1.18, -0.62 - gearDrop, -0.9, 0.34, 0.85, 1.15, PAINT.maroon, 'spat'));
    add(boxFaces(side * 1.18, -0.95 - gearDrop, -0.9, 0.4, 0.55, 0.55, PAINT.tyre, 'wheel'));
  }
  add(boxFaces(0, -0.15, 4.5, 0.16, 0.5, 0.16, PAINT.metal, 'tailWheel'));

  // Spray boom under the lower wing with a row of nozzles.
  add(boxFaces(0, -0.78, 0.75, 9.6, 0.09, 0.09, PAINT.teal, 'sprayBoom'));
  for (let i = -6; i <= 6; i++) {
    add(boxFaces(i * 0.72, -0.9, 0.75, 0.07, 0.18, 0.07, PAINT.dark, 'nozzle'));
  }
  // River scoop pipe that lowers for water pickup.
  if (pose.scoopDown > 0.03) {
    add(boxFaces(0, -0.9 - pose.scoopDown * 0.9, 0.2, 0.16, 1.8 * pose.scoopDown, 0.16, PAINT.teal, 'scoop'));
  }

  // Propeller: blurred disc plus two blades at the current angle.
  const propZ = -3.62;
  const disc = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    disc.push([Math.cos(a) * 1.72, 0.12 + Math.sin(a) * 1.72, propZ]);
  }
  faces.push({ pts: disc, color: 'rgba(40,36,32,0.30)', group: 'propDisc', alpha: 0.32 });
  for (const flip of [0, Math.PI]) {
    const a = pose.propAngle + flip;
    const dx = Math.cos(a), dy = Math.sin(a);
    faces.push({
      pts: [
        [dx * 0.18 - dy * 0.11, 0.12 + dy * 0.18 + dx * 0.11, propZ - 0.03],
        [dx * 1.66 - dy * 0.16, 0.12 + dy * 1.66 + dx * 0.16, propZ - 0.03],
        [dx * 1.66 + dy * 0.16, 0.12 + dy * 1.66 - dx * 0.16, propZ - 0.03],
        [dx * 0.18 + dy * 0.11, 0.12 + dy * 0.18 - dx * 0.11, propZ - 0.03],
      ],
      color: shadeColor('#4a3421', 1.0), group: 'propBlade', doubleSided: true,
    });
  }
  add(boxFaces(0, 0.12, propZ - 0.12, 0.42, 0.42, 0.4, PAINT.maroon, 'spinner'));
  // Exhaust stubs.
  for (const side of [-1, 1]) add(boxFaces(side * 0.62, -0.35, -2.5, 0.16, 0.16, 0.7, PAINT.dark, 'exhaust'));

  return faces;
}

// Rotate a local point into world space at the aircraft's attitude.
export function localToWorld(plane, p) {
  const [lx, ly, lz] = p;
  // Roll about the longitudinal (z) axis, then pitch about x, then yaw.
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr, z1 = lz;
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const x2 = x1, y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp;
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  // Heading 0 faces -Z (north); local -z is the nose.
  return {
    x: plane.x + x2 * ch + z2 * sh,
    y: plane.y + y2,
    z: plane.z - x2 * sh + z2 * ch,
  };
}

export function nosePosition(plane) { return localToWorld(plane, [0, 0.1, -3.8]); }
export function sprayBoomPosition(plane) { return localToWorld(plane, [0, -0.85, 0.8]); }
