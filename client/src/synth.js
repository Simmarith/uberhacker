// Render short, mono one-shots. Times in the scores are milliseconds.
const RATE = 32000;
const TAU = Math.PI * 2;
const { sin, exp } = Math;

export function renderEffect(ctx, duration, score) {
  const buffer = ctx.createBuffer(1, Math.ceil(duration * RATE / 1000), RATE);
  const samples = buffer.getChannelData(0);

  function layer(at, length, sample) {
    const offset = Math.round(at * RATE / 1000);
    const count = Math.round(length * RATE / 1000);
    for (let i = 0; i < count; i++) {
      const t = i * 1000 / RATE;
      const edge = Math.min(1, t * 4, (length - t) / 2);
      samples[offset + i] += edge * sample(t, i / count);
    }
  }

  // Band-limited noise for switch contacts and radio squelch.
  function noise(at, length, low, high, volume) {
    const slow = 1 - exp(-TAU * low / RATE);
    const fast = 1 - exp(-TAU * high / RATE);
    let bass = 0;
    let treble = 0;
    layer(at, length, (_, progress) => {
      const white = Math.random() * 2 - 1;
      bass += slow * (white - bass);
      treble += fast * (white - treble);
      return volume * (treble - bass) * (1 - progress) ** 2;
    });
  }

  // An impact excites the case, the switch plate and a much shorter metallic rattle.
  function strike(at, hz, volume) {
    noise(at, 9, 950, 8400, volume * 1.6);
    layer(at, 46, (t) => {
      const phase = TAU * hz * t / 1000;
      return volume * (
        sin(phase) * exp(-t / 9) +
        0.65 * sin(phase * 2.73) * exp(-t / 4) +
        0.48 * sin(phase * 5.14) * exp(-t / 2)
      );
    });
  }

  // Frequency-shift keying with a start bit, eight data bits and a stop bit.
  // Keep phase continuous as the modem switches between mark and space.
  function packet(at, text, baud, hz, volume) {
    let phase = 0;
    layer(at, text.length * 10000 / baud, (t, progress) => {
      const bit = Math.floor(t * baud / 1000);
      const frame = (text.charCodeAt(Math.floor(bit / 10)) << 1) | 0x200;
      const mark = frame & (1 << (bit % 10));
      phase += TAU * hz * (mark ? 1 : 11 / 6) / RATE;
      return volume * (1 - progress * 0.55) * (sin(phase) + 0.16 * sin(phase * 3));
    });
  }

  // A drive changing speed, with brush chatter tied to the rotation.
  function motor(at, length, startHz, endHz, volume) {
    let phase = 0;
    layer(at, length, (_, p) => {
      const hz = endHz + (startHz - endHz) * (1 - p) ** 2;
      phase += TAU * hz / RATE;
      const rotor = sin(phase) + 0.5 * sin(phase * 2.01);
      const whine = sin(phase * 5 + 1.8 * sin(phase * 3));
      return volume * (rotor + 0.32 * whine) * Math.min(1, 18 * p, 4 * (1 - p));
    });
  }

  score({ layer, noise, strike, packet, motor });
  return buffer;
}
