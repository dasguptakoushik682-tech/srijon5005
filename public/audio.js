// Precision Web Audio API engine: lookahead metronome scheduler with compound meters,
// standard tuning tone generator, and realistic 6-string guitar chord strummer.
let sharedCtx = null;

function getCtx() {
  if (!sharedCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

const OPEN_STRING_FREQS = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63]; // E2 A2 D3 G3 B3 E4

export function scheduleMetronomeClick(time, level = "weak", volume = 0.75) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = level === "primary" ? 1480 : level === "secondary" ? 1100 : 780;
    const peak = Math.max(0.01, (level === "primary" ? 0.36 : level === "secondary" ? 0.25 : 0.16) * volume);
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(peak, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.048);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.055);
  } catch { /* ignore autoplay restrictions */ }
}

export function playMetronomeClick(level = "primary", volume = 0.75) {
  const ctx = getCtx();
  if (!ctx) return;
  scheduleMetronomeClick(ctx.currentTime + 0.005, level, volume);
}

// Accurate lookahead scheduler (25ms check, 110ms audio lookahead window)
export class PrecisionMetronome {
  constructor(onVisualBeat) {
    this.onVisualBeat = onVisualBeat;
    this.running = false;
    this.bpm = 92;
    this.volume = 0.75;
    this.accentEnabled = true;
    this.top = 4;
    this.bottom = 4;
    this.pulseMode = "pulse"; // "pulse" (dotted-quarter for 6/8 & 12/8) or "subdivision" (eighth-note)
    this.nextNoteTime = 0;
    this.stepIndex = 0;
    this.lookaheadTimer = null;
    this.uiTimers = [];
  }

  getSubdivisionSeconds() {
    const isCompound = (this.bottom === 8 && this.top >= 6 && this.top % 3 === 0);
    if (isCompound && this.pulseMode === "pulse") {
      // One dotted-quarter beat contains 3 eighth-note subdivisions.
      return (60 / this.bpm) / 3;
    }
    // Simple meter or explicit subdivision mode: BPM counts one notated beat unit.
    return 60 / this.bpm;
  }

  getAccentLevel(step) {
    if (!this.accentEnabled) return "weak";
    if (step === 0) return "primary";
    const isCompound = (this.bottom === 8 && this.top >= 6 && this.top % 3 === 0);
    if (isCompound && step % 3 === 0) return "secondary";
    return "weak";
  }

  scheduleNextNote() {
    const ctx = getCtx();
    if (!ctx) return;
    const step = this.stepIndex % this.top;
    const level = this.getAccentLevel(step);
    scheduleMetronomeClick(this.nextNoteTime, level, this.volume);

    const delayMs = Math.max(0, (this.nextNoteTime - ctx.currentTime) * 1000);
    const id = setTimeout(() => {
      if (this.running && this.onVisualBeat) {
        this.onVisualBeat(step, level);
      }
    }, delayMs);
    this.uiTimers.push(id);
    if (this.uiTimers.length > 32) this.uiTimers.shift();

    this.nextNoteTime += this.getSubdivisionSeconds();
    this.stepIndex = (this.stepIndex + 1) % this.top;
  }

  start() {
    const ctx = getCtx();
    if (!ctx || this.running) return;
    this.running = true;
    this.stepIndex = 0;
    this.nextNoteTime = ctx.currentTime + 0.04;
    this.lookaheadTimer = setInterval(() => {
      const c = getCtx();
      if (!c) return;
      while (this.nextNoteTime < c.currentTime + 0.11) {
        this.scheduleNextNote();
      }
    }, 25);
  }

  stop() {
    this.running = false;
    if (this.lookaheadTimer) {
      clearInterval(this.lookaheadTimer);
      this.lookaheadTimer = null;
    }
    this.uiTimers.forEach(clearTimeout);
    this.uiTimers = [];
    this.stepIndex = 0;
    if (this.onVisualBeat) this.onVisualBeat(-1, "weak");
  }
}

function pluckString(ctx, freq, startTime, duration = 1.7, peak = 0.14) {
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const osc2Gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc1.type = "sawtooth";
  osc1.frequency.setValueAtTime(freq, startTime);
  osc2.type = "triangle";
  osc2.frequency.setValueAtTime(freq * 2, startTime);
  osc2Gain.gain.setValueAtTime(0.24, startTime);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(Math.min(4800, freq * 8), startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.5), startTime + duration * 0.72);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peak, startTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

  osc1.connect(filter);
  osc2.connect(osc2Gain);
  osc2Gain.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc1.start(startTime);
  osc2.start(startTime);
  osc1.stop(startTime + duration + 0.05);
  osc2.stop(startTime + duration + 0.05);
}

export function playChordStrum(frets) {
  const ctx = getCtx();
  if (!ctx || !Array.isArray(frets)) return;
  try {
    const base = ctx.currentTime + 0.02;
    let idx = 0;
    frets.forEach((fret, stringIdx) => {
      if (fret < 0) return;
      const freq = OPEN_STRING_FREQS[stringIdx] * Math.pow(2, fret / 12);
      pluckString(ctx, freq, base + idx * 0.036, 1.8, 0.13);
      idx++;
    });
  } catch { /* ignore audio errors */ }
}

export function playTuningNote(freq, duration = 2.4) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    pluckString(ctx, freq, ctx.currentTime + 0.01, duration, 0.24);
  } catch { /* ignore audio errors */ }
}
