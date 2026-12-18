import { renderEffect } from './synth.js';

const MASTER_GAIN = 0.7;
let ctx = null;
let output;
let muted = false;

function getCtx() {
  if (muted || typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) {
    ctx = new AudioCtx();
    output = ctx.createGain();
    output.gain.value = MASTER_GAIN;
    output.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function isMuted() {
  return muted;
}

export function setMuted(next) {
  if (muted === !!next) return muted;
  muted = !!next;
  if (ctx) {
    // Fade active tails as well as silencing new cues.
    const now = ctx.currentTime;
    const { gain } = output;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(muted ? 0 : MASTER_GAIN, now + 0.006);
  }
  return muted;
}

// Cache each sound on first use. Merge near-simultaneous copies to avoid clipping.
function effect(duration, score, minIntervalMs = 25) {
  let buffer;
  let lastPlay = -Infinity;
  return (rate = 1, delayMs = 0) => {
    const c = getCtx();
    if (!c || c.currentTime - lastPlay < minIntervalMs / 1000) return;
    buffer ??= renderEffect(c, duration, score);
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(output);
    lastPlay = c.currentTime;
    source.start(lastPlay + delayMs / 1000);
  };
}

// Switch closes, key bottoms out, then the spring kicks back up.
const keys = [330, 372, 306, 348].map((hz, i) => effect(110, ({ strike, noise }) => {
  strike(0, 1230, 0.015);
  strike(5 + i, hz, 0.043);
  noise(7, 32, 320, 3300, 0.08);
  strike(46 + i * 5, hz * 1.86, 0.017);
}));

export function playTick() {
  const key = keys[Math.floor(Math.random() * keys.length)];
  key(0.96 + Math.random() * 0.08);
}

const detent = effect(54, ({ strike }) => {
  strike(0, 890, 0.032);
  strike(5, 495, 0.023);
}, 14);

export function playDialClick(pitch = 0) {
  detent(0.9 + (pitch % 12) * 0.02);
}

const lock = effect(108, ({ strike, packet }) => {
  strike(0, 350, 0.105);
  packet(9, '+', 420, 740, 0.037);
  strike(54, 1220, 0.044);
});

export function playStepHit(stepIdx = 0) {
  lock(2 ** (Math.min(8, stepIdx) / 14));
}

// A batch of windows arriving together shares one incoming transmission.
const incoming = effect(145, ({ noise, packet, strike }) => {
  noise(0, 86, 1200, 5800, 0.105);
  packet(8, 'SYN', 480, 1160, 0.025);
  strike(83, 645, 0.044);
}, 80);

export function playSpawn() {
  incoming(0.95 + Math.random() * 0.1);
}

// A stalled drive retries, then cuts out.
export const playWrong = effect(245, ({ motor, strike, noise }) => {
  for (const at of [0, 94]) {
    strike(at, 223, 0.108);
    motor(at, 74, 158, 106, 0.067);
    noise(at, 58, 450, 3200, 0.18);
    strike(at + 19, 230, 0.064);
    strike(at + 41, 216, 0.054);
  }
  strike(190, 305, 0.076);
});

// A heavy latch, a modem acknowledgement, then the bolt snapping open.
const unlock = effect(280, ({ strike, packet, motor, noise }) => {
  strike(0, 262, 0.134);
  motor(0, 152, 212, 83, 0.079);
  packet(24, 'ACK', 500, 810, 0.043);
  strike(102, 474, 0.092);
  strike(115, 978, 0.058);
  noise(115, 154, 1800, 9000, 0.093);
  packet(121, 'OK', 390, 1620, 0.03);
});

export function playWin(streak = 1) {
  unlock(2 ** (Math.min(6, Math.max(0, streak - 1)) / 16));
}

export const playOtherWin = effect(175, ({ noise, strike, motor }) => {
  noise(0, 98, 600, 4500, 0.085);
  motor(4, 104, 310, 124, 0.028);
  strike(117, 310, 0.064);
});

// Power relay, spindle, accelerating head seeks and a dial-up handshake.
export const playGameStart = effect(725, ({ strike, motor, packet, noise }) => {
  strike(0, 181, 0.15);
  strike(23, 396, 0.09);
  motor(14, 538, 38, 147, 0.058);
  [109, 173, 220, 252, 275, 291].forEach((at, i) => strike(at, 510 + i * 18, 0.068));
  packet(320, 'AT', 240, 830, 0.043);
  noise(409, 197, 740, 5200, 0.16);
  packet(452, 'CONNECT', 520, 1200, 0.035);
  strike(624, 327, 0.11);
  strike(660, 681, 0.055);
});

const root = effect(1180, ({ strike, motor, packet, noise, layer }) => {
  packet(0, 'uid=0', 300, 985, 0.045);
  [0, 80, 120, 160, 200].forEach((at, i) => strike(at, 385 + i * 62, 0.091));
  strike(240, 196, 0.16);
  motor(240, 410, 198, 65, 0.086);
  noise(240, 510, 1600, 8400, 0.15);
  // The carrier locks into a sustained, gently beating fifth.
  layer(240, 930, (t, p) => {
    const phase = 2 * Math.PI * 262 * t / 1000;
    const modulation = 2.4 * Math.exp(-t / 52) * Math.sin(phase * 3);
    const carrier = Math.sin(phase + modulation) + Math.sin(phase * 1.503);
    return 0.062 * carrier * Math.min(1, t / 16) * (1 - p) ** 2;
  });
  packet(477, '#', 190, 1572, 0.029);
  packet(597, '#', 190, 1572, 0.014);
  packet(717, '#', 190, 1572, 0.007);
});

const disconnect = effect(910, ({ strike, motor, noise, packet }) => {
  packet(0, 'NO CARRIER', 620, 680, 0.033);
  noise(94, 330, 630, 5350, 0.15);
  motor(120, 612, 176, 28, 0.067);
  [157, 182, 221, 284, 392].forEach((at) => strike(at, 419, 0.062));
  strike(729, 183, 0.136);
  strike(759, 462, 0.068);
  noise(760, 145, 970, 6900, 0.08);
});

export function playVictory(youWon = true) {
  // The server sends the final round result and game over back to back.
  if (youWon) root(1, 240);
  else disconnect(1, 160);
}
