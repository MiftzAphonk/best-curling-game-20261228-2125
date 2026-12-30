// audio.js — synthesised rink sound with WebAudio: granite rumble while a
// stone slides, the crack of contact, brush swishes while sweeping, and a
// soft chime when an end is scored. No audio files, no network.
'use strict';

const RinkAudio = {
  ctx: null, muted: false, rumble: null, rumbleGain: null,

  ensure() {
    if (this.ctx || this.muted) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const len = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {           // brown noise ≈ stone rumble
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      this.rumble = this.ctx.createBufferSource();
      this.rumble.buffer = buffer; this.rumble.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 420;
      this.rumbleGain = this.ctx.createGain(); this.rumbleGain.gain.value = 0;
      this.rumble.connect(filter).connect(this.rumbleGain).connect(this.ctx.destination);
      this.rumble.start();
    } catch (e) { this.ctx = null; }
  },

  setRumble(speed, sweeping) {
    if (!this.ctx || !this.rumbleGain) return;
    const target = this.muted ? 0 : Math.min(0.5, speed * 0.11) * (sweeping ? 1.25 : 1);
    this.rumbleGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  },

  contact(strength) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1900 + strength * 900, t);
    osc.frequency.exponentialRampToValueAtTime(700, t + 0.07);
    gain.gain.setValueAtTime(Math.min(0.4, 0.1 + strength * 0.35), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.1);
  },

  chime(good) {
    if (!this.ctx || this.muted) return;
    const notes = good ? [659, 880, 1318] : [392, 330];
    notes.forEach((freq, i) => {
      const t = this.ctx.currentTime + i * 0.13;
      const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t); osc.stop(t + 0.55);
    });
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.setRumble(0, false);
    return this.muted;
  },
};
