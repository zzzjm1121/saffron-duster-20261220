// Saffron Duster — game loop and state machine.
// One job: wire input, physics, missions, rendering, HUD and audio together,
// run the title / briefing / flying / debrief flow, and pose the deterministic
// screenshot scenes (?shot=cover|cockpit|spray|dusk).

import { VIEW_W, VIEW_H, RUNWAY, clamp, lerp, wrapAngle } from './config.js';
import { groundHeight, isOnRunway, distanceToRow, SPRAY_ROWS, FIRE_SITES } from './terrain.js';
import { createPlane, stepFlight } from './physics.js';
import { MISSIONS, startMission, stepMission, currentObjective } from './missions.js';
import { renderWorld } from './render.js';
import { drawHud, drawTitleScreen, drawBriefing, drawDebrief, drawHelp, drawPaused } from './hud.js';
import { FlightInput } from './input.js';
import { DusterAudio } from './audio.js';
import { sprayBoomPosition } from './aircraft.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const input = new FlightInput(canvas);
const audio = new DusterAudio();

const state = {
  screen: 'title',           // title | briefing | flying | debrief
  selected: 0,
  mission: null,
  plane: null,
  view: 'chase',
  paused: false,
  help: false,
  time: 0,
  timeOfDay: 0.08,
  particles: [],
  totalScore: 0,
  completed: new Set(),
  camera: { x: 0, y: 200, z: 900, heading: 0, pitch: -0.05, roll: 0 },
  titleOrbit: 0,
  shotMode: null,
  scoopWasFull: false,
};

function spawnForMission(index) {
  const def = MISSIONS[index];
  const plane = createPlane({
    ...def.spawn, fuel: def.fuel, sprayTank: def.sprayTank,
  });
  plane.gearDown = 1; plane.gearTarget = 1;
  return plane;
}

function beginMission(index, skipBriefing = false) {
  state.selected = index;
  state.mission = startMission(index);
  state.plane = spawnForMission(index);
  state.timeOfDay = MISSIONS[index].timeOfDay;
  state.particles.length = 0;
  state.view = 'chase';
  state.paused = false;
  state.screen = skipBriefing ? 'flying' : 'briefing';
  snapCameraBehindPlane();
}

function snapCameraBehindPlane() {
  const p = state.plane;
  state.camera = {
    x: p.x - Math.sin(p.heading) * 26, y: p.y + 8.5,
    z: p.z + Math.cos(p.heading) * 26,
    heading: p.heading, pitch: -0.1, roll: 0,
  };
}

// Chase camera: trails behind and above, eases toward the plane's heading,
// banks a little with her so turns read without fighting the pilot.
function updateCamera(dt) {
  const p = state.plane;
  if (state.view === 'cockpit') {
    state.camera = {
      x: p.x + Math.sin(p.heading) * 0.4, y: p.y + 1.55,
      z: p.z - Math.cos(p.heading) * 0.4,
      heading: p.heading, pitch: p.pitch * 0.92, roll: p.roll * 0.94,
    };
    return;
  }
  const back = 20 + p.speed * 0.09;
  const targetX = p.x - Math.sin(p.heading) * back;
  const targetZ = p.z + Math.cos(p.heading) * back;
  const targetY = Math.max(p.y + 6.8 - p.pitch * 9, groundHeight(targetX, targetZ) + 4.5);
  const ease = 1 - Math.exp(-dt * 3.4);
  state.camera.x = lerp(state.camera.x, targetX, ease);
  state.camera.z = lerp(state.camera.z, targetZ, ease);
  state.camera.y = lerp(state.camera.y, targetY, ease);
  state.camera.heading += wrapAngle(p.heading - state.camera.heading) * (1 - Math.exp(-dt * 2.6));
  state.camera.pitch = lerp(state.camera.pitch, -0.1 + p.pitch * 0.45, ease);
  state.camera.roll = lerp(state.camera.roll, p.roll * 0.38, ease);
}

// Spray plume, scoop wake and touchdown dust particles.
function emitParticles(dt) {
  const p = state.plane;
  if (p.spraying) {
    const boom = sprayBoomPosition(p);
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
    for (let i = 0; i < 15; i++) {
      const side = (Math.random() * 2 - 1) * 4.6;
      state.particles.push({
        x: boom.x + rx * side, y: boom.y - Math.random() * 0.6, z: boom.z + rz * side,
        vx: -fx * p.speed * 0.42 + (Math.random() - 0.5) * 3,
        vy: -3.4 - Math.random() * 2.4,
        vz: -fz * p.speed * 0.42 + (Math.random() - 0.5) * 3,
        life: 1.5 + Math.random() * 0.9, age: 0,
        size: 0.75 + Math.random() * 0.9, color: 'rgba(240,248,225,0.85)',
      });
    }
  }
  if (p.scooping) {
    for (let i = 0; i < 14; i++) {
      state.particles.push({
        x: p.x + (Math.random() - 0.5) * 5, y: groundHeight(p.x, p.z) + 2 + Math.random() * 3,
        z: p.z + (Math.random() - 0.5) * 5,
        vx: (Math.random() - 0.5) * 7, vy: 4 + Math.random() * 6, vz: (Math.random() - 0.5) * 7,
        life: 0.8, age: 0, size: 0.9, color: 'rgba(190,232,250,0.9)',
      });
    }
  }
  for (const particle of state.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy -= dt * 1.1;
    particle.size += dt * 1.5;
    particle.alpha = clamp(1 - particle.age / particle.life, 0, 1) * 0.46;
  }
  state.particles = state.particles.filter((particle) => particle.age < particle.life);
  if (state.particles.length > 900) state.particles.splice(0, state.particles.length - 900);
}

// What the plane is doing to the world this frame, for mission logic.
function missionContext() {
  const p = state.plane;
  const agl = p.y - groundHeight(p.x, p.z);
  let sprayingRow = null, dousingFire = null;
  if (p.spraying && agl < 52) {
    for (const row of SPRAY_ROWS) {
      if (distanceToRow(row, p.x, p.z) < row.width * 0.85) { sprayingRow = row; break; }
    }
    for (const site of FIRE_SITES) {
      if (Math.hypot(p.x - site.x, p.z - site.z) < 58 && agl < 62) { dousingFire = site; break; }
    }
  }
  const stoppedOnStrip = p.onGround && p.speed < 2.2 && isOnRunway(p.x, p.z) && state.mission.elapsed > 6;
  const justScoopedFull = p.scooping && p.sprayTank >= 99 && !state.scoopWasFull;
  state.scoopWasFull = p.sprayTank >= 99;
  return { sprayingRow, dousingFire, stoppedOnStrip, justScoopedFull };
}

function handleFlightEvents(events) {
  for (const event of events) {
    if (event.type === 'touchdown') {
      audio.touchdownThump(event.verdict.score < 55);
      state.mission.message = `Touchdown: ${event.verdict.label} (${event.verdict.score}/100, sink ${event.verdict.sinkRate.toFixed(1)} m/s)`;
      state.mission.messageTimer = 5;
      for (let i = 0; i < 22; i++) {
        state.particles.push({
          x: state.plane.x + (Math.random() - 0.5) * 6, y: state.plane.y - 1,
          z: state.plane.z + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 9, vy: 2 + Math.random() * 4, vz: (Math.random() - 0.5) * 9,
          life: 1.1, age: 0, size: 1.4, color: 'rgba(216,192,150,0.8)',
        });
      }
    } else if (event.type === 'liftoff') {
      state.mission.message = 'Airborne. Follow the gold arrow to your objective.';
      state.mission.messageTimer = 4.5;
    } else if (event.type === 'stall-start') {
      state.mission.message = 'Stall! Nose down, throttle up.';
      state.mission.messageTimer = 3;
    } else if (event.type === 'boundary') {
      state.mission.message = 'The valley rim turns you home.';
      state.mission.messageTimer = 2.5;
    }
  }
}

function handleMissionEvents(events) {
  for (const event of events) {
    if (event.type === 'objective-done') {
      if (event.objective.type === 'ring') audio.ringWhoosh(); else audio.objectiveChime();
    } else if (event.type === 'mission-success') {
      audio.successFanfare();
      if (!state.completed.has(state.mission.def.id)) {
        state.completed.add(state.mission.def.id);
        state.totalScore += state.mission.score;
      }
      state.screen = 'debrief';
    } else if (event.type === 'mission-failed') {
      audio.failSting();
      state.screen = 'debrief';
    }
  }
}

function stepFlying(dt) {
  const frame = input.frame();
  state.plane.brake = frame.brake;
  const flightEvents = stepFlight(state.plane, frame, dt, state.time);
  handleFlightEvents(flightEvents);
  const missionEvents = stepMission(state.mission, state.plane, missionContext(), dt);
  handleMissionEvents(missionEvents);
  // The day slides on while you fly, faster on the dusk sortie.
  const dayRate = state.mission.def.id === 'dusk-short-tank' ? 0.00042 : 0.00012;
  state.timeOfDay = clamp(state.timeOfDay + dt * dayRate, 0, 1);
  emitParticles(dt);
  updateCamera(dt);
  audio.update(state.plane, state.plane.spraying);
}

function handleActions() {
  for (const action of input.takeActions()) {
    audio.ensureStarted();
    if (action === 'm') { audio.setMuted(!audio.muted); continue; }
    if (action === 'h') { state.help = !state.help; continue; }
    if (state.screen === 'title') {
      if (action === '1' || action === '2' || action === '3') {
        state.selected = Number(action) - 1;
        beginMission(state.selected);
      } else if (action === 'enter' || action === ' ') {
        beginMission(state.selected);
      } else if (action === 'click') {
        const w = 372, y = 428;
        for (let i = 0; i < 3; i++) {
          const x = 62 + i * (w + 22);
          if (input.mouseX * VIEW_W >= x && input.mouseX * VIEW_W <= x + w
            && input.mouseY * VIEW_H >= y && input.mouseY * VIEW_H <= y + 218) {
            state.selected = i;
            beginMission(i);
          }
        }
      } else if (action === 'arrowleft') state.selected = (state.selected + 2) % 3;
      else if (action === 'arrowright') state.selected = (state.selected + 1) % 3;
    } else if (state.screen === 'briefing') {
      if (action === 'enter' || action === ' ' || action === 'click') state.screen = 'flying';
      else if (action === 'escape') state.screen = 'title';
    } else if (state.screen === 'flying') {
      if (action === 'c') { state.view = state.view === 'chase' ? 'cockpit' : 'chase'; snapCameraBehindPlane(); }
      else if (action === 'p') state.paused = !state.paused;
      else if (action === 'r') beginMission(state.selected, true);
      else if (action === 'f') state.plane.flapTarget = state.plane.flapTarget > 0.5 ? 0 : 1;
      else if (action === 'g') state.plane.gearTarget = state.plane.gearTarget > 0.5 ? 0 : 1;
      else if (action === 'escape') { state.screen = 'title'; state.paused = false; }
    } else if (state.screen === 'debrief') {
      if (action === 'r') beginMission(state.selected, true);
      else if (action === 'enter' && state.mission.success && state.selected < 2) beginMission(state.selected + 1);
      else if (action === 'escape') state.screen = 'title';
    }
  }
}

// Title backdrop: the Duster parked on the strip at dawn, camera drifting.
function setupTitleScene() {
  if (!state.plane || state.screen === 'title') {
    state.mission = startMission(state.selected);
    state.plane = spawnForMission(0);
    state.plane.x = RUNWAY.x + 6; state.plane.z = 150; state.plane.heading = 0.5;
    state.plane.y = RUNWAY.elevation + 2.1; state.plane.onGround = true;
    state.plane.propAngle = state.time * 3;
    state.timeOfDay = 0.07;
  }
  state.titleOrbit += 0.0009;
  const cx = state.plane.x + Math.sin(state.titleOrbit) * 34;
  const cz = state.plane.z + Math.cos(state.titleOrbit) * 34;
  state.camera = {
    x: cx, y: state.plane.y + 9, z: cz,
    heading: Math.atan2(state.plane.x - cx, -(state.plane.z - cz)),
    pitch: -0.14, roll: 0,
  };
}

// Deterministic screenshot poses: real flight state, warmed-up particles.
function setupShot(name) {
  state.shotMode = name;
  if (name === 'cover') {
    beginMission(0, true);
    Object.assign(state.plane, {
      x: 322, y: 206, z: -628, heading: 2.34, pitch: 0.04, roll: -0.28,
      speed: 49, throttle: 0.78, onGround: false, fuel: 86, sprayTank: 74, hull: 100,
    });
    state.mission.current = 1;
    state.mission.score = 400;
    state.mission.message = 'Ring 2 — Amberford climb. Bank her round, keep the speed up.';
    state.mission.messageTimer = 9;
    state.timeOfDay = 0.07;
  } else if (name === 'cockpit') {
    beginMission(0, true);
    Object.assign(state.plane, {
      x: RUNWAY.x, y: 236, z: 690, heading: 0, pitch: -0.1, roll: 0.05,
      speed: 41, throttle: 0.55, onGround: false, fuel: 72, sprayTank: 58, hull: 96,
    });
    state.mission.current = 5;
    state.mission.score = 2400;
    state.mission.message = 'Final gate, then line up on Terrace Strip 36.';
    state.mission.messageTimer = 9;
    state.view = 'cockpit';
    state.timeOfDay = 0.16;
  } else if (name === 'spray') {
    beginMission(0, true);
    const row = SPRAY_ROWS[0];
    Object.assign(state.plane, {
      x: row.x - 14, y: row.elevation + 23, z: row.z + 190, heading: row.heading + 0.03,
      pitch: 0.01, roll: 0.08, speed: 38, throttle: 0.66, onGround: false,
      fuel: 64, sprayTank: 47, hull: 100, spraying: true,
    });
    state.mission.current = 6;
    state.mission.objectives[6].coverage = 38;
    state.mission.score = 3050;
    state.mission.message = 'Dusting Terrace Row A — low, slow, straight down the crop lines.';
    state.mission.messageTimer = 9;
    state.timeOfDay = 0.22;
    // Warm the plume so the still shows a full spray fan.
    for (let i = 0; i < 46; i++) {
      state.plane.spraying = true;
      emitParticles(1 / 30);
      state.plane.z -= 1.15;
    }
  } else if (name === 'dusk') {
    beginMission(2, true);
    Object.assign(state.plane, {
      x: -430, y: 168, z: 690, heading: -0.16, pitch: -0.02, roll: -0.2,
      speed: 44, throttle: 0.6, onGround: false, fuel: 17, sprayTank: 25, hull: 92,
    });
    state.mission.current = 5;
    state.mission.score = 2000;
    state.mission.elapsed = 196;
    state.mission.message = 'Final gate — then the strip, before the light goes.';
    state.mission.messageTimer = 9;
    state.timeOfDay = 0.88;
  }
  snapCameraBehindPlane();
  updateCamera(1);
  if (state.view === 'cockpit') updateCamera(0.016);
  else {
    // Offset the chase camera to the quarter so the biplane reads in 3D.
    const p = state.plane;
    const side = name === 'spray' ? -11 : 10.5;
    state.camera.x += Math.cos(p.heading) * side;
    state.camera.z += Math.sin(p.heading) * side;
    state.camera.y += 3.2;
    const lookX = p.x + Math.sin(p.heading) * 46;
    const lookZ = p.z - Math.cos(p.heading) * 46;
    state.camera.heading = Math.atan2(lookX - state.camera.x, -(lookZ - state.camera.z));
    state.camera.pitch = -0.13;
  }
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) setupShot(shot);

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  state.time += dt;
  handleActions();

  if (state.screen === 'title') {
    setupTitleScene();
    renderWorld(ctx, { ...state, view: 'chase', particles: [] });
    drawTitleScreen(ctx, { missions: MISSIONS, selected: state.selected, time: state.time });
  } else if (state.screen === 'briefing') {
    updateCamera(dt);
    renderWorld(ctx, state);
    drawBriefing(ctx, state.mission);
  } else if (state.screen === 'flying' || state.screen === 'debrief') {
    if (state.screen === 'flying' && !state.paused && !state.shotMode) stepFlying(dt);
    else if (state.shotMode) {
      state.plane.propAngle += dt * 30;
      if (state.shotMode === 'spray') { state.plane.spraying = true; emitParticles(dt); }
    }
    renderWorld(ctx, state);
    drawHud(ctx, state);
    if (state.screen === 'debrief') drawDebrief(ctx, state.mission, state.totalScore);
    if (state.paused) drawPaused(ctx);
  }
  if (state.help) drawHelp(ctx);
}
requestAnimationFrame(frame);

// Hooks for headless verification: drive the sim without a pilot.
window.__duster = {
  state, MISSIONS, beginMission, stepFlight, createPlane,
  currentObjective: () => currentObjective(state.mission),
};
