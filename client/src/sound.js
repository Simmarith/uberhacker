// Procedural Web Audio synth for crisp retro cyberdeck sound effects.
// Zero external assets, zero latency, gracefully no-ops when muted or unsupported.

const STORAGE_KEY = 'uberhacker.muted';

let ctx = null;
let muted = (() => {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
})();

function getCtx() {
  if (muted) return null;
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function tone(freq, { type = 'sine', duration = 0.08, gain = 0.07, delay = 0, endFreq = null } = {}) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const amp = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(gain, now + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(amp);
  amp.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function isMuted() {
  return muted;
}

export function setMuted(next) {
  muted = !!next;
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  return muted;
}

export function playTick() {
  tone(640 + Math.random() * 80, { type: 'triangle', duration: 0.024, gain: 0.025 });
}

export function playDialClick(pitch = 0) {
  tone(420 + (pitch % 12) * 28, { type: 'square', duration: 0.02, gain: 0.02 });
}

export function playStepHit(stepIdx = 0) {
  const base = 440 * Math.pow(1.12246, Math.min(8, stepIdx * 2));
  tone(base, { type: 'triangle', duration: 0.07, gain: 0.055 });
}

export function playSpawn() {
  tone(320, { type: 'sine', duration: 0.06, gain: 0.035, endFreq: 520 });
}

export function playWrong() {
  tone(170, { type: 'sawtooth', duration: 0.14, gain: 0.055, endFreq: 110 });
  tone(135, { type: 'sawtooth', duration: 0.14, gain: 0.04, delay: 0.07, endFreq: 95 });
}

export function playWin(streak = 1) {
  // Pitch climbs with combo streak!
  const boost = Math.pow(1.06, Math.min(6, Math.max(0, streak - 1)));
  tone(523.25 * boost, { type: 'triangle', duration: 0.09, gain: 0.07, delay: 0 });
  tone(659.25 * boost, { type: 'triangle', duration: 0.1, gain: 0.07, delay: 0.055 });
  tone(783.99 * boost, { type: 'triangle', duration: 0.16, gain: 0.08, delay: 0.11 });
}

export function playOtherWin() {
  tone(390, { type: 'sine', duration: 0.07, gain: 0.035, endFreq: 310 });
}

export function playGameStart() {
  [330, 440, 554.37, 659.25].forEach((f, i) => {
    tone(f, { type: 'triangle', duration: 0.11, gain: 0.055, delay: i * 0.055 });
  });
}

export function playVictory(youWon = true) {
  const notes = youWon
    ? [523.25, 659.25, 783.99, 1046.5]
    : [440, 392, 349.23, 329.63];
  notes.forEach((f, i) => {
    tone(f, { type: 'triangle', duration: 0.2, gain: 0.07, delay: i * 0.09 });
  });
}
