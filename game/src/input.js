// Keyboard and mouse flight controls.
// One job: turn held keys and mouse position into one clean input frame,
// and report one-shot actions (camera, gear, flaps, pause...) as events.

export class FlightInput {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouseX = 0.5; this.mouseY = 0.5; this.mouseSteer = false;
    this.mouseDown = false;
    canvas.addEventListener('keydown', () => {});
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) e.preventDefault();
      if (!e.repeat) {
        this.actions.push(key);
        if (key === 'x') this.mouseSteer = !this.mouseSteer;
      }
      this.keys.add(key);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = (e.clientX - rect.left) / rect.width;
      this.mouseY = (e.clientY - rect.top) / rect.height;
    });
    canvas.addEventListener('mousedown', () => { this.mouseDown = true; this.actions.push('click'); });
    window.addEventListener('mouseup', () => { this.mouseDown = false; });
    canvas.addEventListener('touchstart', (e) => {
      const t = e.touches[0], rect = canvas.getBoundingClientRect();
      this.mouseX = (t.clientX - rect.left) / rect.width;
      this.mouseY = (t.clientY - rect.top) / rect.height;
      this.mouseSteer = true; this.actions.push('click');
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      const t = e.touches[0], rect = canvas.getBoundingClientRect();
      this.mouseX = (t.clientX - rect.left) / rect.width;
      this.mouseY = (t.clientY - rect.top) / rect.height;
      e.preventDefault();
    }, { passive: false });
  }

  held(...names) { return names.some((n) => this.keys.has(n)); }

  // Drain one-shot actions pressed since the last frame.
  takeActions() {
    const out = this.actions;
    this.actions = [];
    return out;
  }

  // The continuous control frame the physics step consumes.
  frame() {
    let pitch = 0, roll = 0, rudder = 0, throttleDelta = 0;
    if (this.held('arrowup')) pitch += 1;          // Up arrow: nose up (arcade)
    if (this.held('arrowdown')) pitch -= 1;
    if (this.held('arrowleft', 'a')) roll -= 1;
    if (this.held('arrowright', 'd')) roll += 1;
    if (this.held('q')) rudder -= 1;
    if (this.held('e')) rudder += 1;
    if (this.held('w', 'shift')) throttleDelta += 0.55;
    if (this.held('s', 'control')) throttleDelta -= 0.55;
    if (this.mouseSteer) {
      roll += (this.mouseX - 0.5) * 2.4;
      pitch += (0.5 - this.mouseY) * 1.9;
    }
    const clampUnit = (v) => Math.max(-1, Math.min(1, v));
    return {
      pitch: clampUnit(pitch), roll: clampUnit(roll), rudder,
      throttleDelta, throttleSet: null,
      brake: this.held('b'),
      spray: this.held(' ') || (this.mouseSteer && this.mouseDown),
    };
  }
}

export const CONTROL_LINES = [
  ['W / S', 'Throttle up / down'],
  ['Arrows or A D', 'Pitch and bank (X toggles mouse steer)'],
  ['Q / E', 'Rudder'],
  ['Space', 'Spray the hopper (hold)'],
  ['F / G / B', 'Flaps / gear / wheel brake'],
  ['C', 'Chase / cockpit camera'],
  ['P / R / M / H', 'Pause / restart sortie / mute / help'],
  ['1 2 3', 'Pick a sortie on the title screen'],
];
