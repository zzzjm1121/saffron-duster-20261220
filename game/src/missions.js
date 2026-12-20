// Three sorties over the terraced valley, each with different work to do:
// thread rings and dust rows at dawn, scoop the river to douse stubble fires,
// then thread the rings again at dusk on a short tank and land before dark.
// One job: objectives, progress, scoring and the debrief.

import { RUNWAY, clamp } from './config.js';
import { SPRAY_ROWS, FIRE_SITES, groundHeight } from './terrain.js';

const ring = (id, label, x, y, z, radius = 30) => ({ type: 'ring', id, label, x, y, z, radius, done: false, points: 400 });
const sprayRow = (row) => ({
  type: 'spray', id: row.id, label: `Dust ${row.label}`, row, coverage: 0, needed: 55,
  x: row.x, y: row.elevation + 26, z: row.z, done: false, points: 650,
});
const fire = (site) => ({
  type: 'fire', id: site.id, label: `Douse: ${site.label}`, site, doused: 0, needed: 100,
  x: site.x, y: site.elevation + 30, z: site.z, done: false, points: 800,
});
const landHome = (label = 'Land on Terrace Strip 36 and stop') => ({
  type: 'land', id: 'land-home', label, x: RUNWAY.x, y: RUNWAY.elevation + 8,
  z: (RUNWAY.zNear + RUNWAY.zFar) / 2, done: false, points: 700,
});

export const MISSIONS = [
  {
    id: 'dawn-terraces', number: 1, title: 'Dawn Terraces',
    brief: 'First light over the saffron terraces. Thread six survey rings, then dust four marked rows low and slow. Mind the stall horn in the turns.',
    timeOfDay: 0.06, fuel: 100, sprayTank: 100, timeLimit: 420,
    spawn: { x: RUNWAY.x, y: RUNWAY.elevation + 2.1, z: RUNWAY.zNear - 40, heading: 0, speed: 0, onGround: true },
    objectives: () => [
      ring('dawn-1', 'Ring 1 — over the river bend', 60, 150, -760),
      ring('dawn-2', 'Ring 2 — Amberford climb', 520, 210, -420),
      ring('dawn-3', 'Ring 3 — east bench', 760, 250, 60),
      ring('dawn-4', 'Ring 4 — south turn', 420, 190, 640),
      ring('dawn-5', 'Ring 5 — west terraces', -760, 230, 520),
      ring('dawn-6', 'Ring 6 — strip approach', -560, 160, -40),
      sprayRow(SPRAY_ROWS[0]), sprayRow(SPRAY_ROWS[1]),
      sprayRow(SPRAY_ROWS[2]), sprayRow(SPRAY_ROWS[3]),
      landHome(),
    ],
  },
  {
    id: 'river-scoop', number: 2, title: 'River Scoop',
    brief: 'Stubble fires are walking toward Amberford. Scoop the river low and fast to fill the hopper, then douse all four fires before they spread.',
    timeOfDay: 0.34, fuel: 88, sprayTank: 0, timeLimit: 480,
    spawn: { x: RUNWAY.x, y: RUNWAY.elevation + 2.1, z: RUNWAY.zNear - 40, heading: 0, speed: 0, onGround: true },
    objectives: () => [
      { type: 'scoop', id: 'scoop-first', label: 'Scoop the river: low pass over the water', x: 40, y: 34, z: -520, done: false, points: 350 },
      fire(FIRE_SITES[0]), fire(FIRE_SITES[1]), fire(FIRE_SITES[2]), fire(FIRE_SITES[3]),
      landHome(),
    ],
  },
  {
    id: 'dusk-short-tank', number: 3, title: 'Dusk Short Tank',
    brief: 'The light is going and the tank is short. Six rings in the fading glow, then put her on the strip before the fuel — or the daylight — runs out.',
    timeOfDay: 0.8, fuel: 34, sprayTank: 25, timeLimit: 300,
    spawn: { x: -180, y: 235, z: 980, heading: 0.25, speed: 47, throttle: 0.72, onGround: false },
    objectives: () => [
      ring('dusk-1', 'Ring 1 — last light south', 240, 205, 560),
      ring('dusk-2', 'Ring 2 — Amberford windows', 620, 225, 40),
      ring('dusk-3', 'Ring 3 — north bench', 480, 260, -620),
      ring('dusk-4', 'Ring 4 — river crossing', -60, 185, -880),
      ring('dusk-5', 'Ring 5 — west ridge', -880, 245, -420),
      ring('dusk-6', 'Ring 6 — final gate', -560, 150, 300),
      landHome('Land on Terrace Strip 36 before dark'),
    ],
  },
];

export function startMission(index) {
  const def = MISSIONS[index];
  return {
    def, index, objectives: def.objectives(), current: 0,
    score: 0, breakdown: [], elapsed: 0, finished: false, success: false,
    failReason: '', message: def.brief, messageTimer: 7,
    ringsThreaded: 0, rowsDusted: 0, firesDoused: 0, scoops: 0,
  };
}

export function currentObjective(mission) {
  return mission.objectives[mission.current] || null;
}

function completeObjective(mission, objective, note) {
  objective.done = true;
  mission.score += objective.points;
  mission.breakdown.push({ label: objective.label, points: objective.points, note: note || '' });
  mission.current += 1;
  const next = currentObjective(mission);
  mission.message = next ? `Done. Next: ${next.label}` : 'All objectives complete.';
  mission.messageTimer = 5;
  if (objective.type === 'ring') mission.ringsThreaded += 1;
  if (objective.type === 'spray') mission.rowsDusted += 1;
  if (objective.type === 'fire') mission.firesDoused += 1;
  if (objective.type === 'scoop') mission.scoops += 1;
  return { type: 'objective-done', objective };
}

// Advance objective logic. `context` carries what the plane is doing this
// frame: spraying over a row, dousing a fire, scooping, stopped on the strip.
export function stepMission(mission, plane, context, dt) {
  const events = [];
  if (mission.finished) return events;
  mission.elapsed += dt;
  mission.messageTimer = Math.max(0, mission.messageTimer - dt);
  const objective = currentObjective(mission);
  if (!objective) return events;

  if (objective.type === 'ring') {
    const d = Math.hypot(plane.x - objective.x, plane.y - objective.y, plane.z - objective.z);
    if (d < objective.radius) events.push(completeObjective(mission, objective, 'Threaded clean'));
  } else if (objective.type === 'spray') {
    if (context.sprayingRow === objective.row) {
      objective.coverage = clamp(objective.coverage + dt * 16, 0, 100);
      if (objective.coverage >= objective.needed) {
        events.push(completeObjective(mission, objective, `${Math.round(objective.coverage)}% coverage`));
      }
    }
  } else if (objective.type === 'fire') {
    if (context.dousingFire === objective.site) {
      objective.doused = clamp(objective.doused + dt * 34, 0, 100);
      if (objective.doused >= objective.needed) {
        events.push(completeObjective(mission, objective, 'Fire out'));
      }
    }
  } else if (objective.type === 'scoop') {
    if (plane.sprayTank >= 85) events.push(completeObjective(mission, objective, 'Hopper full'));
  } else if (objective.type === 'land') {
    if (context.stoppedOnStrip) {
      const verdict = plane.lastTouchdown;
      const bonus = verdict ? Math.round(verdict.score * 4) : 0;
      objective.points += bonus;
      events.push(completeObjective(mission, objective,
        verdict ? `${verdict.label}, touchdown ${verdict.score}/100` : 'Stopped on the strip'));
    }
  }

  // Refills count wherever they happen; the scoop sortie needs several.
  if (context.justScoopedFull) mission.scoops += 1;

  // Endings: every objective done, or the sortie is lost.
  if (mission.current >= mission.objectives.length && !mission.finished) {
    const timeBonus = Math.max(0, Math.round((mission.def.timeLimit - mission.elapsed) * 2));
    const fuelBonus = Math.round(plane.fuel * 6);
    const hullBonus = Math.round(plane.hull * 5);
    mission.breakdown.push({ label: 'Time in hand', points: timeBonus, note: `${Math.round(mission.elapsed)}s flown` });
    mission.breakdown.push({ label: 'Fuel remaining', points: fuelBonus, note: `${Math.round(plane.fuel)}%` });
    mission.breakdown.push({ label: 'Airframe intact', points: hullBonus, note: `${Math.round(plane.hull)}% hull` });
    mission.score += timeBonus + fuelBonus + hullBonus;
    mission.finished = true; mission.success = true;
    events.push({ type: 'mission-success' });
  }
  if (plane.crashed && !mission.finished) {
    mission.finished = true; mission.success = false;
    mission.failReason = 'The Duster is down in the terraces. The valley keeps the score.';
    events.push({ type: 'mission-failed' });
  }
  if (mission.elapsed > mission.def.timeLimit && !mission.finished) {
    mission.finished = true; mission.success = false;
    mission.failReason = mission.def.id === 'dusk-short-tank'
      ? 'Darkness took the valley before the strip did.'
      : 'The sortie window closed with work still undone.';
    events.push({ type: 'mission-failed' });
  }
  return events;
}

export function objectiveDistance(objective, plane) {
  if (!objective) return 0;
  return Math.hypot(plane.x - objective.x, plane.y - objective.y, plane.z - objective.z);
}

// Progress fraction for the current objective, for the HUD bar.
export function objectiveProgress(objective, plane) {
  if (!objective) return 1;
  if (objective.type === 'spray') return clamp(objective.coverage / objective.needed, 0, 1);
  if (objective.type === 'fire') return clamp(objective.doused / objective.needed, 0, 1);
  if (objective.type === 'scoop') return clamp(plane.sprayTank / 85, 0, 1);
  return 0;
}

export function gradeForScore(score, mission) {
  const max = mission.objectives.reduce((sum, o) => sum + o.points, 0) + 1500;
  const ratio = score / Math.max(1, max);
  if (ratio >= 0.82) return 'Valley legend';
  if (ratio >= 0.66) return 'Seasoned duster';
  if (ratio >= 0.5) return 'Steady hand';
  if (ratio >= 0.34) return 'Learning the rows';
  return 'First season';
}

export function ringAltitudeLabel(objective) {
  return `${Math.round(objective.y - groundHeight(objective.x, objective.z))} m over the fields`;
}
