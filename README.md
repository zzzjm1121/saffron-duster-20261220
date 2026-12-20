# Saffron Duster — Terraced Valley Spray Run

![make.fun competition](https://make.fun/badge/best-flight-game-20261220-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261220-1200/zzzjm1121/saffron-duster-20261220/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261220-1200/zzzjm1121/saffron-duster-20261220/reward.svg)

A crop-dusting biplane flight game built for the make.fun
[best flight game](https://make.fun/c/best-flight-game-20261220-1200) bounty.
Pure canvas software-3D, no libraries, no network: open `game/index.html`
through any static server (or `node serve.ts`) and fly.

You are the valley's duster pilot. Below you: saffron and green terraces
stepping down to a winding river, the village of Amberford, pine stands,
snow peaks on the rim, and one grass-and-gravel strip — Terrace Strip 36.

## The three sorties

1. **Dawn Terraces** — first light. Thread six survey rings, then dust four
   marked terrace rows low and slow, and land her home.
2. **River Scoop** — stubble fires are walking toward Amberford. Scoop the
   river low and fast to fill the hopper, douse all four fires, land.
3. **Dusk Short Tank** — six rings in the fading light on 34% fuel. Put her
   on the strip before the fuel — or the daylight — runs out.

Every sortie is scored: objectives, time in hand, fuel remaining, airframe
intact, and a touchdown bonus judged on sink rate, speed, gear and alignment
(greased / firm / hard / bent the gear / crashed).

## Flying her

| Keys | Action |
| --- | --- |
| W / S | Throttle up / down |
| Arrow keys, A / D | Pitch and bank |
| Q / E | Rudder |
| Space (hold) | Spray the hopper |
| F / G / B | Flaps / gear / wheel brake |
| C | Chase camera / cockpit camera |
| X | Toggle mouse steering (hold mouse button to spray) |
| P / R / M / H | Pause / restart sortie / mute / help |
| 1 2 3, Enter | Pick and start a sortie |

The flight model rewards discipline: bank to turn, mind the stall horn when
slow and nose-high, watch fuel and hull, ride out the valley gusts, and plan
your hopper — dusting drains it, a low pass over the river scoops it full
again. The HUD carries speed and altitude tapes, a compass ribbon, an
objective arrow with distance, fuel/hull/hopper bars, a throttle lever and a
valley chart; the cockpit view swaps the tapes for a lit instrument panel
with airspeed, altimeter, attitude ball, heading, fuel, hopper sight glass
and warning lamps. Engine, spray hiss, stall horn and chimes are generated
with WebAudio — there are no audio files.

## Layout

- `game/index.html` — the page; loads `game/src/main.js`
- `game/src/config.js` — constants, palette, lighting rigs
- `game/src/terrain.js` — terraced valley heightfield, river, runway, village
- `game/src/aircraft.js` — the biplane, built from flat-shaded polygons
- `game/src/physics.js` — flight model, stall, wind, landing judgement
- `game/src/missions.js` — the three sorties, objectives, scoring
- `game/src/render.js` — software 3D renderer, chase and cockpit views
- `game/src/hud.js` — tapes, compass, valley chart, screens
- `game/src/input.js` — keyboard and mouse controls
- `game/src/audio.js` — generated engine/spray/chime audio
- `game/src/main.js` — game loop, state machine, screenshot poses
- `main.ts` — hands `game/` and `screenshots/` in with a dossier
  (`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`)
- `screenshots/` — cover, cockpit, spray pass and dusk final, rendered by the
  game's own `?shot=cover|cockpit|spray|dusk` poses

MIT licensed. Original art, names and code; any resemblance to a real
crop-duster is the valley's fault.
