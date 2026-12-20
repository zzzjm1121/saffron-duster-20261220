// Arcade flight model with real consequences: throttle, pitch, bank and turn,
// stall, flaps and gear drag, fuel burn, wind gusts, hull damage and a
// landing judgement that reads sink rate, speed, gear and alignment.
// One job: move the aeroplane and say what the ground did to it.

import { AIRCRAFT, GRAVITY, clamp, lerp, wrapAngle } from './config.js';
import { groundHeight, isOnRunway, isOverRiver, riverCenterX } from './terrain.js';

export function createPlane(spawn) {
  return {
    x: spawn.x, y: spawn.y, z: spawn.z,
    heading: spawn.heading || 0, pitch: 0, roll: 0,
    speed: spawn.speed || 0, verticalSpeed: 0,
    throttle: spawn.throttle || 0,
    fuel: spawn.fuel ?? AIRCRAFT.fuelCapacity,
    sprayTank: spawn.sprayTank ?? AIRCRAFT.sprayCapacity,
    hull: 100, gearDown: 1, gearTarget: 1, flaps: 0, flapTarget: 0,
    onGround: spawn.onGround || false, stalled: false, crashed: false,
    spraying: false, scooping: false, scoopDown: 0,
    propAngle: 0, flex: 0, brake: false, windPush: 0,
    lastTouchdown: null, airTime: 0,
  };
}

// Wind over the valley: a steady westerly plus slow gusts that shove the plane.
export function windAt(time, y) {
  const gust = Math.sin(time * 0.37) * 0.6 + Math.sin(time * 1.13 + 2.0) * 0.4;
  const strength = (2.2 + gust * 2.6) * clamp(y / 160, 0.35, 1.4);
  return { x: strength, z: strength * 0.35 * Math.sin(time * 0.21), gust };
}

// Step the flight model. `input` = {pitch, roll, rudder, throttleDelta,
// throttleSet, brake, spray}. Returns events the game loop reacts to.
export function stepFlight(plane, input, dt, time) {
  const events = [];
  if (plane.crashed) { plane.propAngle += dt * 2; return events; }

  // Throttle and engine.
  if (input.throttleSet !== null && input.throttleSet !== undefined) plane.throttle = clamp(input.throttleSet, 0, 1);
  plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  const engineOn = plane.fuel > 0;
  if (engineOn) plane.fuel = Math.max(0, plane.fuel - AIRCRAFT.fuelBurn * (0.25 + plane.throttle) * dt);
  const thrust = engineOn ? plane.throttle : 0;
  plane.propAngle += dt * (4 + thrust * 46 + plane.speed * 0.35);

  // Gear and flaps travel at a believable rate.
  plane.gearDown += clamp(plane.gearTarget - plane.gearDown, -dt * 0.8, dt * 0.8);
  plane.flaps += clamp(plane.flapTarget - plane.flaps, -dt * 1.4, dt * 1.4);

  // Attitude: stick pitch and roll, with stability pulling back to level.
  const authority = clamp(plane.speed / 34, 0.25, 1.15) * (plane.stalled ? 0.45 : 1);
  plane.pitch = clamp(plane.pitch + input.pitch * 0.85 * authority * dt, -AIRCRAFT.maxPitch, AIRCRAFT.maxPitch);
  plane.roll = clamp(plane.roll + input.roll * 2.1 * authority * dt, -AIRCRAFT.maxRoll, AIRCRAFT.maxRoll);
  if (!input.roll) plane.roll = lerp(plane.roll, 0, dt * 0.9);
  if (!input.pitch && !plane.onGround) plane.pitch = lerp(plane.pitch, plane.stalled ? -0.32 : 0.02, dt * 0.55);

  // Coordinated turn from bank, plus rudder skid.
  const turn = Math.tan(plane.roll) * GRAVITY / Math.max(plane.speed, 16);
  plane.heading = wrapAngle(plane.heading + clamp(turn, -AIRCRAFT.turnRate, AIRCRAFT.turnRate) * dt
    + (input.rudder || 0) * 0.22 * dt);

  // Energy: thrust, drag (gear/flaps/brake), gravity along the flight path.
  const drag = 0.0018 * plane.speed * plane.speed
    + plane.gearDown * 0.55 + plane.flaps * 0.8
    + (plane.brake && plane.onGround ? 6.5 : 0)
    + (plane.scooping ? 2.4 : 0);
  const accel = thrust * 8.4 - drag - Math.sin(plane.pitch) * GRAVITY * 0.92;
  plane.speed = clamp(plane.speed + accel * dt, 0, AIRCRAFT.maxSpeed + 14);

  // Stall: slow and nose-high, the wing quits and the nose drops.
  const stallLine = AIRCRAFT.stallSpeed - plane.flaps * 4.5;
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < stallLine && plane.pitch > 0.05;
  if (plane.stalled) {
    plane.pitch = lerp(plane.pitch, -0.34, dt * 1.8);
    plane.roll += Math.sin(time * 7.3) * dt * 0.55;
    if (!wasStalled) events.push({ type: 'stall-start' });
  }

  // Velocity from attitude; lift decides how much of the pitch becomes climb.
  const liftFactor = clamp((plane.speed - stallLine * 0.55) / 26, 0, 1.12) + plane.flaps * 0.1;
  let climb = Math.sin(plane.pitch) * plane.speed * liftFactor;
  if (!plane.onGround && plane.speed < stallLine) climb -= (stallLine - plane.speed) * 0.55;
  // On the roll the wheels hold her down until rotation speed.
  if (plane.onGround && plane.speed < AIRCRAFT.rotateSpeed - plane.flaps * 3) climb = Math.min(climb, 0);
  plane.verticalSpeed = lerp(plane.verticalSpeed, climb, dt * 2.6);

  const wind = windAt(time, plane.y);
  plane.windPush = wind.gust;
  const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
  plane.x += (fx * plane.speed * Math.cos(plane.pitch) + wind.x * (plane.onGround ? 0.05 : 0.55)) * dt;
  plane.z += (fz * plane.speed * Math.cos(plane.pitch) + wind.z * (plane.onGround ? 0.05 : 0.55)) * dt;
  plane.y += plane.verticalSpeed * dt;
  plane.flex = lerp(plane.flex, clamp((liftFactor - 0.6) * 0.55 + Math.abs(plane.roll) * 0.22, -0.1, 0.5), dt * 3);

  // Spraying drains the hopper; scooping the river refills it.
  plane.spraying = Boolean(input.spray) && plane.sprayTank > 0 && !plane.onGround;
  if (plane.spraying) plane.sprayTank = Math.max(0, plane.sprayTank - AIRCRAFT.sprayRate * dt);
  const agl = plane.y - groundHeight(plane.x, plane.z);
  plane.scooping = !plane.onGround && isOverRiver(plane.x, plane.z) && agl < 16 && plane.speed > 26;
  plane.scoopDown = lerp(plane.scoopDown, plane.scooping ? 1 : 0, dt * 2.2);
  if (plane.scooping && plane.sprayTank < AIRCRAFT.sprayCapacity) {
    plane.sprayTank = Math.min(AIRCRAFT.sprayCapacity, plane.sprayTank + AIRCRAFT.scoopRate * dt);
    events.push({ type: 'scooping' });
  }

  // Ground contact: landing judgement or a crash, never a silent clip-through.
  const ground = groundHeight(plane.x, plane.z);
  const gearHeight = 1.55 * plane.gearDown + 0.55;
  if (plane.y <= ground + gearHeight) {
    const sink = -plane.verticalSpeed;
    if (!plane.onGround && plane.airTime > 1.2) {
      const verdict = judgeTouchdown(plane, sink);
      plane.lastTouchdown = verdict;
      events.push({ type: 'touchdown', verdict });
      if (verdict.crash) {
        plane.crashed = true; plane.hull = Math.max(0, plane.hull - verdict.damage);
        plane.speed = 0; plane.throttle = 0; plane.y = ground + 0.8;
        plane.roll = lerp(plane.roll, 0.5, 0.7); plane.pitch = -0.12;
        return events;
      }
      plane.hull = Math.max(0, plane.hull - verdict.damage);
      if (plane.hull <= 0) { plane.crashed = true; events.push({ type: 'hull-gone' }); }
    }
    plane.onGround = true;
    plane.y = ground + gearHeight;
    plane.verticalSpeed = 0;
    plane.pitch = lerp(plane.pitch, plane.speed > AIRCRAFT.rotateSpeed ? plane.pitch : 0.06, dt * 4);
    plane.roll = lerp(plane.roll, 0, dt * 5);
    // Rolling resistance; a rough field shakes the hull at speed.
    plane.speed = Math.max(0, plane.speed - (isOnRunway(plane.x, plane.z) ? 0.7 : 2.6) * dt
      - (plane.brake ? 7 * dt : 0));
    if (!isOnRunway(plane.x, plane.z) && plane.speed > 30) {
      plane.hull = Math.max(0, plane.hull - dt * 2.2);
      events.push({ type: 'rough-ground' });
    }
    // Lift off again when fast enough and the stick comes back.
    if (plane.speed > AIRCRAFT.rotateSpeed - plane.flaps * 3 && plane.pitch > 0.1) {
      plane.onGround = false; plane.airTime = 0;
      events.push({ type: 'liftoff' });
    }
  } else {
    if (plane.onGround) {
      plane.onGround = false; plane.airTime = 0;
      if (plane.speed > AIRCRAFT.rotateSpeed - plane.flaps * 3) events.push({ type: 'liftoff' });
    }
    plane.airTime += dt;
  }

  // Soft valley boundary: nudge the nose home instead of a wall.
  const distHome = Math.hypot(plane.x, plane.z);
  if (distHome > 2500) {
    const home = Math.atan2(-plane.x, plane.z);
    plane.heading += wrapAngle(home - plane.heading) * dt * 0.35;
    events.push({ type: 'boundary' });
  }
  return events;
}

// Greased / firm / hard / crash, from sink, speed, gear, bank and surface.
export function judgeTouchdown(plane, sinkRate) {
  const onStrip = isOnRunway(plane.x, plane.z);
  const aligned = Math.abs(wrapAngle(plane.heading)) < 0.35 || Math.abs(wrapAngle(plane.heading - Math.PI)) < 0.35;
  let score = 100;
  score -= Math.max(0, sinkRate - 1.2) * 13;
  score -= Math.max(0, plane.speed - 38) * 1.6;
  score -= Math.abs(plane.roll) * 55;
  if (plane.gearDown < 0.7) score -= 46;
  if (!onStrip) score -= 22;
  if (onStrip && !aligned) score -= 26;
  score = clamp(Math.round(score), 0, 100);
  const crash = sinkRate > 7.5 || Math.abs(plane.roll) > 0.75 || (plane.gearDown < 0.3 && plane.speed > 34);
  let label = 'Greased it on';
  if (crash) label = 'Crashed';
  else if (score >= 82) label = 'Greased it on';
  else if (score >= 62) label = 'Firm arrival';
  else if (score >= 40) label = 'Hard landing';
  else label = 'Bent the gear';
  const damage = crash ? 100 : clamp(Math.round((100 - score) * 0.32), 0, 34);
  return { score, label, crash, damage, sinkRate, speed: plane.speed, onStrip, aligned, gearDown: plane.gearDown };
}

export function altitudeAgl(plane) { return plane.y - groundHeight(plane.x, plane.z); }
export function riverDistance(plane) { return Math.abs(plane.x - riverCenterX(plane.z)); }
