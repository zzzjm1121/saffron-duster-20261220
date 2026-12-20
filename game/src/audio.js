// Generated WebAudio: radial engine putter, spray hiss, objective chime,
// stall horn and touchdown thump. No audio files, nothing fetched.
// One job: make the valley sound flown. Starts on first user gesture.

export class DusterAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.sprayGain = null;
    this.hornGain = null;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    // Engine: two detuned saws through a lowpass, putter from an LFO on gain.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0.0;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 620;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 31;
    const subGain = ctx.createGain(); subGain.gain.value = 0.5;
    const putter = ctx.createOscillator(); putter.type = 'sine'; putter.frequency.value = 13;
    const putterGain = ctx.createGain(); putterGain.gain.value = 0.012;
    putter.connect(putterGain); putterGain.connect(this.engineGain.gain);
    this.engineOsc.connect(filter); sub.connect(subGain); subGain.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(ctx.destination);
    this.engineOsc.start(); sub.start(); putter.start();
    this.engineFilter = filter;

    // Spray hiss: filtered white noise, gain follows the boom.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noiseSrc = ctx.createBufferSource(); noiseSrc.buffer = noise; noiseSrc.loop = true;
    const hissFilter = ctx.createBiquadFilter(); hissFilter.type = 'bandpass'; hissFilter.frequency.value = 3400;
    this.sprayGain = ctx.createGain(); this.sprayGain.gain.value = 0;
    noiseSrc.connect(hissFilter); hissFilter.connect(this.sprayGain); this.sprayGain.connect(ctx.destination);
    noiseSrc.start();

    // Stall horn: a reedy square, gated by the flight model.
    const horn = ctx.createOscillator(); horn.type = 'square'; horn.frequency.value = 740;
    this.hornGain = ctx.createGain(); this.hornGain.gain.value = 0;
    horn.connect(this.hornGain); this.hornGain.connect(ctx.destination);
    horn.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ctx && muted) {
      this.engineGain.gain.value = 0; this.sprayGain.gain.value = 0; this.hornGain.gain.value = 0;
    }
  }

  // Called every frame with the plane's state.
  update(plane, spraying) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 0.18 + plane.throttle * 0.82;
    this.engineOsc.frequency.setTargetAtTime(48 + rpm * 88, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(420 + rpm * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(plane.crashed ? 0 : 0.028 + rpm * 0.05, t, 0.12);
    this.sprayGain.gain.setTargetAtTime(spraying ? 0.05 : 0, t, 0.06);
    this.hornGain.gain.setTargetAtTime(plane.stalled ? 0.018 : 0, t, 0.03);
  }

  blip(freq, when, length, gainValue, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(when); osc.stop(when + length + 0.02);
  }

  objectiveChime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.blip(880, t, 0.22, 0.06); this.blip(1318, t + 0.1, 0.3, 0.06);
  }
  ringWhoosh() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.blip(520, t, 0.18, 0.04, 'triangle'); this.blip(1040, t + 0.07, 0.24, 0.05, 'triangle');
  }
  touchdownThump(hard) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.blip(hard ? 58 : 84, t, 0.28, hard ? 0.16 : 0.09, 'sine');
    if (hard) this.blip(140, t + 0.03, 0.2, 0.08, 'square');
  }
  failSting() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.blip(392, t, 0.3, 0.06, 'triangle'); this.blip(311, t + 0.18, 0.42, 0.06, 'triangle');
  }
  successFanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => this.blip(f, t + i * 0.13, 0.4, 0.06, 'triangle'));
  }
}
