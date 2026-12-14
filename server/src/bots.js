const { CHALLENGE_META } = require('./challenges');

// CPU opponent tiers: each tier has per-action speed settings (in seconds)
// so bots actually "play" each generated challenge instance — e.g. checking
// Caesar shifts one by one, scanning lists/grids until they hit the target,
// or typing out phrases character by character.
const BOT_TIERS = {
  easy: {
    id: 'easy',
    label: 'Script Kiddie',
    short: 'chill',
    speedMult: 2.1,      // fallback multiplier
    jitter: 0.25,
    missChance: 0.25,    // sometimes fumbles once before solving
    speeds: {
      reactionSec: 1.4,
      charSec: 0.34,
      cipherCheckSec: 0.85,
      matrixScanSec: 0.22,
      matrixClickSec: 0.55,
      portStepSec: 1.15,
      portLockSec: 1.4,
      commitScanSec: 0.9,
      commitDragSec: 1.2,
      choiceReadSec: 1.8,
      nearMissSec: 0.7,
      mathStepSec: 0.95,
      cidrMathSec: 4.5,
    },
  },
  normal: {
    id: 'normal',
    label: 'Netrunner',
    short: 'balanced',
    speedMult: 1.25,     // fallback multiplier
    jitter: 0.2,
    missChance: 0.12,
    speeds: {
      reactionSec: 0.85,
      charSec: 0.19,
      cipherCheckSec: 0.45,
      matrixScanSec: 0.12,
      matrixClickSec: 0.35,
      portStepSec: 0.65,
      portLockSec: 0.85,
      commitScanSec: 0.5,
      commitDragSec: 0.75,
      choiceReadSec: 1.05,
      nearMissSec: 0.4,
      mathStepSec: 0.55,
      cidrMathSec: 2.6,
    },
  },
  hard: {
    id: 'hard',
    label: 'Zero-Day',
    short: 'brutal',
    speedMult: 0.72,     // fallback multiplier
    jitter: 0.15,
    missChance: 0.04,
    speeds: {
      reactionSec: 0.45,
      charSec: 0.11,
      cipherCheckSec: 0.22,
      matrixScanSec: 0.06,
      matrixClickSec: 0.2,
      portStepSec: 0.35,
      portLockSec: 0.45,
      commitScanSec: 0.26,
      commitDragSec: 0.45,
      choiceReadSec: 0.58,
      nearMissSec: 0.2,
      mathStepSec: 0.3,
      cidrMathSec: 1.4,
    },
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

// Simulate how many seconds a bot of `tier` takes to actually "play" a
// specific generated challenge instance using its speed settings.
function simulateBotPlaySec(tier, challenge) {
  const s = tier.speeds;
  const type = challenge.type;
  const answer = String(challenge._answer || '');

  switch (type) {
    case 'cipherCrack': {
      // Checks each Caesar shift one by one (1.._shift) before advancing.
      const shift = typeof challenge._shift === 'number'
        ? challenge._shift
        : Math.max(1, Math.round((challenge.maxShift || 10) / 2));
      return s.reactionSec + shift * s.cipherCheckSec + 0.35;
    }

    case 'fastType': {
      const phrase = challenge.phrase || answer;
      return s.reactionSec + phrase.length * s.charSec;
    }

    case 'hexMatrix': {
      const grid = Array.isArray(challenge.grid) ? challenge.grid : [];
      const seq = Array.isArray(challenge.sequence) ? challenge.sequence : [];
      let sec = s.reactionSec;
      for (const byte of seq) {
        const idx = grid.indexOf(byte);
        const cellsChecked = idx >= 0 ? idx + 1 : Math.ceil(grid.length / 2);
        sec += cellsChecked * s.matrixScanSec + s.matrixClickSec;
      }
      return sec;
    }

    case 'portKnock': {
      const ports = Array.isArray(challenge.ports) ? challenge.ports : [1];
      const offset = typeof challenge.knockOffset === 'number' ? challenge.knockOffset : 200;
      const dialSteps = Math.max(0.5, offset / 100);
      return s.reactionSec + ports.length * (s.portLockSec + dialSteps * s.portStepSec);
    }

    case 'gitReparent': {
      const commits = Array.isArray(challenge.commits) ? challenge.commits : [];
      const idx = commits.findIndex((c) => c.sha === answer);
      const checked = idx >= 0 ? idx + 1 : Math.ceil(commits.length / 2);
      return s.reactionSec + checked * s.commitScanSec + s.commitDragSec;
    }

    case 'phishHunter': {
      const senders = Array.isArray(challenge.senders) ? challenge.senders : [];
      const idx = senders.findIndex((item) => item.email === answer);
      const checked = idx >= 0 ? idx + 1 : Math.ceil(senders.length / 2);
      return s.reactionSec + checked * s.choiceReadSec;
    }

    case 'packetSniffer': {
      const packets = Array.isArray(challenge.packets) ? challenge.packets : [];
      const idx = packets.findIndex((p) => p.id === answer);
      const checked = idx >= 0 ? idx + 1 : Math.ceil(packets.length / 2);
      return s.reactionSec + checked * s.choiceReadSec;
    }

    case 'accessControl': {
      const options = Array.isArray(challenge.options) ? challenge.options : [];
      const idx = options.findIndex((o) => o.id === answer);
      const checked = idx >= 0 ? idx + 1 : Math.ceil(options.length / 2);
      return s.reactionSec + 0.5 + checked * s.choiceReadSec * 1.25;
    }

    case 'hashHunt': {
      const options = Array.isArray(challenge.options) ? challenge.options : [];
      const prefix = String(challenge.prefix || '');
      const idx = options.findIndex((o) => o.id === answer);
      const stopAt = idx >= 0 ? idx : Math.max(0, options.length - 1);
      let sec = s.reactionSec;
      for (let i = 0; i <= stopAt && i < options.length; i++) {
        sec += s.choiceReadSec;
        if (i < stopAt && prefix.length > 0 && String(options[i].digest || '').startsWith(prefix[0])) {
          sec += s.nearMissSec;
        }
      }
      return sec;
    }

    case 'hexToDec':
    case 'decToHex':
    case 'binToDec': {
      const tokenMatch = String(challenge.prompt || '').match(/0x([0-9a-f]+)|\b([01]{4,})\b|\b(\d+)\b/i);
      const raw = tokenMatch ? (tokenMatch[1] || tokenMatch[2] || tokenMatch[3]) : answer;
      const units = Math.max(1, raw.length);
      return s.reactionSec + units * s.mathStepSec + answer.length * s.charSec;
    }

    case 'getNet':
    case 'broadcast': {
      const cidrMatch = String(challenge.prompt || '').match(/\/(\d+)/);
      const cidr = cidrMatch ? parseInt(cidrMatch[1], 10) : 24;
      const byteAligned = cidr % 8 === 0;
      return s.reactionSec + 4 * s.mathStepSec + (byteAligned ? 0 : s.cidrMathSec) + answer.length * s.charSec;
    }

    case 'xor': {
      const nums = String(challenge.prompt || '').match(/(\d+)\s+XOR\s+(\d+)/i);
      const maxVal = nums ? Math.max(parseInt(nums[1], 10), parseInt(nums[2], 10)) : 255;
      const bits = Math.max(4, maxVal.toString(2).length);
      return s.reactionSec + bits * s.mathStepSec * 0.75 + answer.length * s.charSec;
    }

    default: {
      const meta = CHALLENGE_META[challenge.gameType] || CHALLENGE_META[type];
      const diff = challenge.difficulty || 'normal';
      const baseSec = (meta && meta.baseSolveSec && meta.baseSolveSec[diff]) || 5.5;
      return baseSec * tier.speedMult;
    }
  }
}

// Compute how long a CPU takes to crack a specific challenge (in ms).
// Simulates the bot playing the actual challenge instance, then applies
// concurrent window focus spread, human-like jitter, and occasional fumbles.
function estimateBotSolveMs(bot, challenge, concurrentCount = 3) {
  const tier = BOT_TIERS[bot.tier] || BOT_TIERS.normal;
  const playSec = simulateBotPlaySec(tier, challenge);

  // When multiple windows are open, humans and bots can't focus all of them
  // simultaneously, so add a small attention-spread factor.
  const spreadFactor = 1 + Math.max(0, concurrentCount - 1) * 0.14;

  // Random multiplier centered around 1.0 ± jitter
  const randFactor = 1 + (Math.random() * 2 - 1) * tier.jitter;

  // Occasional simulated typo/re-check delay
  const fumbleSec = Math.random() < tier.missChance ? 1.2 + Math.random() * 2.2 : 0;

  const totalSec = Math.max(1.0, playSec * spreadFactor * randFactor + fumbleSec);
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
