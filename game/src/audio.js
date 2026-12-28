// Aurora Ice — every sound is synthesised here with WebAudio: granite
// clacks, brush swishes, the low rumble of a sliding stone, score chimes
// and a soft northern pad. No audio files, no network.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.slideNodes = null;
    this.padNodes = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    return true;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) { this.stopSlide(); this.stopPad(); }
    if (this.master) this.master.gain.value = on ? 0.55 : 0;
  }

  noiseBuffer(seconds) {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, rate * seconds, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Granite on granite: a short bright clack with a stone-body thock.
  clack(strength = 0.5) {
    if (!this.enabled || !this.ensure()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.09);
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 2400 + strength * 1600; band.Q.value = 7;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.5 * strength + 0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(band).connect(gain).connect(this.master);
    src.start(t); src.stop(t + 0.12);
    const body = this.ctx.createOscillator();
    body.type = 'sine'; body.frequency.setValueAtTime(210, t);
    body.frequency.exponentialRampToValueAtTime(120, t + 0.09);
    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.22 * strength, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    body.connect(bodyGain).connect(this.master);
    body.start(t); body.stop(t + 0.11);
  }

  // One brush stroke: filtered noise sweeping down in pitch.
  swish(intensity = 0.5) {
    if (!this.enabled || !this.ensure()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.28);
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass'; band.Q.value = 1.1;
    band.frequency.setValueAtTime(1500, t);
    band.frequency.exponentialRampToValueAtTime(650, t + 0.24);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16 * intensity + 0.02, t + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
    src.connect(band).connect(gain).connect(this.master);
    src.start(t); src.stop(t + 0.3);
  }

  // The travelling rumble under a sliding stone; call setSlide each frame.
  startSlide() {
    if (!this.enabled || !this.ensure() || this.slideNodes) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(2); src.loop = true;
    const low = this.ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 420;
    const gain = this.ctx.createGain(); gain.gain.value = 0;
    src.connect(low).connect(gain).connect(this.master);
    src.start();
    this.slideNodes = { src, gain, low };
  }

  setSlide(speed, sweeping) {
    if (!this.slideNodes || !this.ctx) return;
    const t = this.ctx.currentTime;
    const level = Math.min(0.20, speed * 0.035) * (sweeping ? 1.5 : 1);
    this.slideNodes.gain.gain.setTargetAtTime(level, t, 0.08);
    this.slideNodes.low.frequency.setTargetAtTime(300 + speed * 90, t, 0.1);
  }

  stopSlide() {
    if (!this.slideNodes || !this.ctx) return;
    const { src, gain } = this.slideNodes;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    setTimeout(() => { try { src.stop(); } catch (e) { /* already stopped */ } }, 260);
    this.slideNodes = null;
  }

  tone(freq, at, length, type = 'sine', level = 0.16) {
    const osc = this.ctx.createOscillator();
    osc.type = type; osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(this.master);
    osc.start(at); osc.stop(at + length + 0.05);
  }

  // A little five-note aurora arpeggio for points; a low pair for a loss.
  chime(points = 1) {
    if (!this.enabled || !this.ensure()) return;
    const t = this.ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const notes = Math.min(2 + points, scale.length);
    for (let i = 0; i < notes; i++) this.tone(scale[i], t + i * 0.11, 0.55, 'triangle', 0.15);
  }

  lowBell() {
    if (!this.enabled || !this.ensure()) return;
    const t = this.ctx.currentTime;
    this.tone(196, t, 0.9, 'sine', 0.18);
    this.tone(146.83, t + 0.16, 1.1, 'sine', 0.16);
  }

  click() {
    if (!this.enabled || !this.ensure()) return;
    this.tone(880, this.ctx.currentTime, 0.07, 'triangle', 0.07);
  }

  release() {
    if (!this.enabled || !this.ensure()) return;
    const t = this.ctx.currentTime;
    this.tone(329.63, t, 0.22, 'triangle', 0.10);
    this.tone(493.88, t + 0.07, 0.3, 'triangle', 0.10);
  }

  // A barely-there pad under the menu, two detuned triangles through a
  // slow filter — the sound of cold air over the sheet.
  startPad() {
    if (!this.enabled || !this.ensure() || this.padNodes) return;
    const gain = this.ctx.createGain(); gain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 640;
    const oscs = [130.81, 196.0, 261.63, 329.63].map((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle'; osc.frequency.value = freq;
      osc.detune.value = i % 2 ? 5 : -5;
      osc.connect(filter); osc.start();
      return osc;
    });
    filter.connect(gain).connect(this.master);
    gain.gain.setTargetAtTime(0.035, this.ctx.currentTime, 1.2);
    this.padNodes = { oscs, gain };
  }

  stopPad() {
    if (!this.padNodes || !this.ctx) return;
    const { oscs, gain } = this.padNodes;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    setTimeout(() => oscs.forEach((o) => { try { o.stop(); } catch (e) { /* done */ } }), 900);
    this.padNodes = null;
  }
}
