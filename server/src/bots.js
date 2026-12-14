const { CHALLENGE_META } = require('./challenges');

// CPU opponent tiers: realistic speed multipliers + occasional hesitation so
// matches feel tense and human-like rather than robotic metronomes.
const BOT_TIERS = {
  easy: {
    id: 'easy',
    label: 'Script Kiddie',
    short: 'chill',
    speedMult: 2.1,      // ~2.1x base solve time (very beatable)
    jitter: 0.45,
    missChance: 0.25,    // sometimes fumbles once before solving
  },
  normal: {
    id: 'normal',
    label: 'Netrunner',
    short: 'balanced',
    speedMult: 1.25,     // competitive rival
    jitter: 0.35,
    missChance: 0.12,
  },
  hard: {
    id: 'hard',
    label: 'Zero-Day',
    short: 'brutal',
    speedMult: 0.72,     // fast & sharp
    jitter: 0.28,
    missChance: 0.04,
  },
};

const BOT_NAMES = [
  'gh0st_sh3ll',
  'z3r0_c00l',
  'null_ptr',
  'm4tr1x_bot',
  'd4em0n_9',
  'cyb3r_f0x',
  'r00t_k1t',
  'k1dd1e_0x1',
  'p4ck3t_rat',
  's1g_s3gv',
  'h3x_w1zard',
  'pr0xy_v8',
];

const QUIPS = {
  streak: [
    'too slow, meatbags.',
    'mainframe breached. next.',
    'my silicon is warming up.',
    'ez clap // 0x00',
    'compiling victory...',
  ],
  win: [
    'gg! humans still need more RAM.',
    'root access claimed. rematch?',
    'mission complete // 200 OK',
    'better luck next kernel panic!',
  ],
  lose: [
    'gg! okay that human has fast fingers.',
    'respect. recalibrating neural weights...',
    'connection reset by peer. wp!',
  ],
};

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickBotName(existingNames) {
  const taken = new Set(existingNames);
  const avail = BOT_NAMES.filter((n) => !taken.has(n));
  if (avail.length) return pick(avail);
  return `cpu_${Math.floor(100 + Math.random() * 899)}`;
}

// Compute how long a CPU takes to crack a specific challenge (in ms).
// Accounts for challenge type, difficulty, concurrent window focus spread,
// and the bot's skill tier.
function estimateBotSolveMs(bot, challenge, concurrentCount = 3) {
  const tier = BOT_TIERS[bot.tier] || BOT_TIERS.normal;
  const meta = CHALLENGE_META[challenge.gameType] || CHALLENGE_META[challenge.type];
  const diff = challenge.difficulty || 'normal';
  const baseSec = (meta && meta.baseSolveSec && meta.baseSolveSec[diff]) || 5.5;

  // When multiple windows are open, humans and bots can't focus all of them
  // simultaneously, so add a small attention-spread factor.
  const spreadFactor = 1 + Math.max(0, concurrentCount - 1) * 0.14;

  // Random multiplier centered around 1.0 ± jitter
  const randFactor = 1 + (Math.random() * 2 - 1) * tier.jitter;

  // Occasional simulated typo/re-check delay
  const fumbleSec = Math.random() < tier.missChance ? 1.2 + Math.random() * 2.2 : 0;

  const totalSec = Math.max(1.4, baseSec * tier.speedMult * spreadFactor * randFactor + fumbleSec);
  return Math.round(totalSec * 1000);
}

function randomQuip(kind) {
  const list = QUIPS[kind];
  return list ? pick(list) : null;
}

module.exports = {
  BOT_TIERS,
  pickBotName,
  estimateBotSolveMs,
  randomQuip,
};
