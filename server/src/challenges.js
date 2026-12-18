// Challenge generators. Each returns { type, prompt, answer, hint, data? }.
// `answer` is the canonical solution string (server-only); verification is
// done via normalize() so capitalization / whitespace don't matter.

function rand(max) {
  // inclusive 0..max
  return Math.floor(Math.random() * (max + 1));
}

function pick(arr) {
  return arr[rand(arr.length - 1)];
}

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rand(i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---- helpers -------------------------------------------------------------

function randIp() {
  return [rand(255), rand(255), rand(255), rand(255)];
}

function maskOctets(cidr) {
  const mask = [0, 0, 0, 0];
  let bits = cidr;
  for (let i = 0; i < 4; i++) {
    const take = Math.min(8, Math.max(0, bits));
    mask[i] = (256 - Math.pow(2, 8 - take)) & 255;
    bits -= 8;
  }
  return mask;
}

const HEX = '0123456789abcdef';

function randSha(len) {
  let s = '';
  for (let i = 0; i < len; i++) s += HEX[rand(15)];
  return s;
}

function caesarShift(text, shift) {
  const s = ((shift % 26) + 26) % 26;
  return text.replace(/[A-Z]/g, (ch) => {
    const code = ch.charCodeAt(0) - 65;
    return String.fromCharCode(((code + s) % 26) + 65);
  });
}

// ---- pools ---------------------------------------------------------------

const COMMIT_MSGS = [
  'init repo', 'add auth middleware', 'fix off-by-one', 'refactor parser',
  'patch buffer overflow', 'bump deps', 'wire up sockets', 'inject payload',
  'spoof headers', 'rotate keys', 'cache busting', 'handle edge case',
  'silence linter', 'add rootkit hook', 'tune firewall rules', 'seed rng',
  'harden tls', 'drop privileges', 'flush dns', 'fork daemon',
  'hotfix memory leak', 'sign release tar', 'strip debug symbols', 'bypass waf',
];

const WORD_POOL = [
  'override', 'mainframe', 'firewall', 'payload', 'kernel', 'exploit',
  'backdoor', 'sudo', 'packet', 'subnet', 'daemon', 'cipher', 'rootkit',
  'buffer', 'inject', 'spoof', 'proxy', 'handshake', 'bytecode', 'token',
  'netcat', 'zeroday', 'sandbox', 'decrypt', 'keylog', 'uplink', 'socket',
  'symlink', 'crontab', 'checksum', 'hexedit', 'shellcode', 'protocol', 'gateway',
  'terminal', 'overload', 'breach', 'stealth', 'traceroute', 'localhost',
];

const CIPHER_PHRASES = {
  easy: [
    'ROOT ACCESS', 'OPEN PORT', 'PING HOST', 'SSH LOGIN',
    'DROP TABLE', 'SEND PACKET', 'KILL DAEMON', 'READ MEMORY',
    'SUDO REBOOT', 'DUMP STACK', 'KEY ROTATE', 'FLUSH CACHE',
  ],
  normal: [
    'BYPASS THE FIREWALL', 'ACCESS GRANTED NOW', 'INJECT SHELL PAYLOAD',
    'DECRYPT SECRET KEYS', 'OVERRIDE SYSTEM LOCK', 'TUNNEL THROUGH PROXY',
    'ESCALATE ROOT PRIVS', 'CAPTURE LIVE PACKETS', 'SPOOF TARGET HEADERS',
    'TRACE UPLINK SIGNAL', 'CRACK MASTER CIPHER', 'PATCH KERNEL MODULE',
  ],
  hard: [
    'ESTABLISH COVERT BACKDOOR UPLINK',
    'DISABLE INTRUSION DETECTION SYSTEM',
    'EXTRACT ENCRYPTED DATABASE SNAPSHOT',
    'REDIRECT TRAFFIC THROUGH TOR RELAY',
    'INITIALIZE ZERO DAY EXPLOIT CHAIN',
    'VERIFY SIGNED ARTIFACT FINGERPRINT',
    'REWRITE BOOTLOADER MEMORY SECTORS',
    'INTERCEPT HANDSHAKE SESSION TOKENS',
  ],
};

const PHISH_SETS = [
  { tier: 'easy', brand: 'PayPal', legit: '@paypal.com', phish: '@paypal-alerts.net' },
  { tier: 'easy', brand: 'Google', legit: '@google.com', phish: '@google-login.org' },
  { tier: 'easy', brand: 'Microsoft', legit: '@microsoft.com', phish: '@microsoft-support.net' },
  { tier: 'easy', brand: 'GitHub', legit: '@github.com', phish: '@github-security.org' },
  { tier: 'normal', brand: 'Amazon', legit: '@amazon.com', phish: '@amaz0n.com' },
  { tier: 'normal', brand: 'Apple', legit: '@apple.com', phish: '@app1e.com' },
  { tier: 'normal', brand: 'Netflix', legit: '@netflix.com', phish: '@netf1ix.com' },
  { tier: 'normal', brand: 'Stripe', legit: '@stripe.com', phish: '@str1pe.com' },
  { tier: 'hard', brand: 'LinkedIn', legit: '@linkedin.com', phish: '@linkedin-secure.com' },
  { tier: 'hard', brand: 'Spotify', legit: '@spotify.com', phish: '@spotify-account.com' },
  { tier: 'hard', brand: 'Cloudflare', legit: '@cloudflare.com', phish: '@cloudflare-dns.com' },
  { tier: 'hard', brand: 'Discord', legit: '@discord.com', phish: '@discord-staff.com' },
];

const FIRST_NAMES = [
  'jessica', 'michael', 'sarah', 'david', 'emily',
  'james', 'lisa', 'robert', 'amanda', 'thomas',
  'alex', 'priya', 'marcus', 'elena', 'noah',
];

// ---- difficulty config ---------------------------------------------------

const DIFFICULTIES = ['easy', 'normal', 'hard'];

const DIFFICULTY_CONFIG = {
  easy: {
    words: 1,
    cidrs: [8, 16, 24],
    maxNum: 15,
    bits: 4,
    xorMax: 15,
    knockPorts: 1,
    knockOffset: 60,
    reparent: { commits: 5, prefix: 6 },
    choices: 3,
    hashPrefix: 5,
    cipherShiftMax: 9,
    matrixSize: 3,
    matrixSeq: 2,
    phishCount: 2,
  },
  normal: {
    words: 2,
    cidrs: [8, 16, 24],
    maxNum: 255,
    bits: 8,
    xorMax: 255,
    knockPorts: 2,
    knockOffset: 220,
    reparent: { commits: 8, prefix: 8 },
    choices: 4,
    hashPrefix: 7,
    cipherShiftMax: 18,
    matrixSize: 4,
    matrixSeq: 3,
    phishCount: 2,
  },
  hard: {
    words: 4,
    cidrs: [12, 18, 20, 26, 28, 30],
    maxNum: 4095,
    bits: 12,
    xorMax: 4095,
    knockPorts: 4,
    knockOffset: 800,
    reparent: { commits: 14, prefix: 10 },
    choices: 5,
    hashPrefix: 10,
    cipherShiftMax: 25,
    matrixSize: 5,
    matrixSeq: 4,
    phishCount: 3,
  },
};

function cfg(difficulty, overrides = {}) {
  const base = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.normal;
  return {
    ...base,
    ...overrides,
    reparent: { ...base.reparent, ...(overrides.reparent || {}) },
  };
}

// ---- metadata & curated playlists (shared with client) -------------------

const CHALLENGE_META = {
  fastType: {
    label: 'Fast Type',
    short: 'Type hacker terms cleanly at top speed',
    category: 'reflex',
    icon: '⌨',
    baseSolveSec: { easy: 3.0, normal: 4.5, hard: 7.5 },
  },
  hexMatrix: {
    label: 'Hex Breach',
    short: 'Locate and click target hex bytes in memory order',
    category: 'reflex',
    icon: '▦',
    baseSolveSec: { easy: 3.5, normal: 5.5, hard: 8.5 },
  },
  cipherCrack: {
    label: 'Cipher Shift',
    short: 'Rotate the Caesar dial until ciphertext snaps into English',
    category: 'crypto',
    icon: '🔐',
    baseSolveSec: { easy: 4.0, normal: 6.0, hard: 8.5 },
  },
  portKnock: {
    label: 'Port Knock',
    short: 'Spin the rotary safe dial to hit target ports in order',
    category: 'reflex',
    icon: '◎',
    baseSolveSec: { easy: 4.2, normal: 6.8, hard: 11.0 },
  },
  gitReparent: {
    label: 'Git Re-Parent',
    short: 'Drag HEAD onto the commit matching the SHA prefix',
    category: 'security',
    icon: '⎇',
    baseSolveSec: { easy: 3.5, normal: 5.2, hard: 7.8 },
  },
  phishHunter: {
    label: 'Phish Hunter',
    short: 'Spot and report the spoofed email sender domain',
    category: 'security',
    icon: '✉',
    baseSolveSec: { easy: 3.2, normal: 4.6, hard: 6.2 },
  },
  packetSniffer: {
    label: 'Packet Sniffer',
    short: 'Flag exfiltration, port scans, DNS tunnels, or C2 beacons',
    category: 'security',
    icon: '◈',
    baseSolveSec: { easy: 3.6, normal: 5.0, hard: 6.8 },
  },
  accessControl: {
    label: 'Access Control',
    short: 'Pick the least-privilege policy with the exact right scope',
    category: 'security',
    icon: '⛨',
    baseSolveSec: { easy: 4.0, normal: 5.8, hard: 7.4 },
  },
  hashHunt: {
    label: 'Hash Hunt',
    short: 'Match the release SHA-256 digest against its fingerprint',
    category: 'crypto',
    icon: '#',
    baseSolveSec: { easy: 3.4, normal: 4.8, hard: 6.6 },
  },
  convert: {
    label: 'Base Convert',
    short: 'Convert between hex, decimal, and binary numbers',
    category: 'math',
    icon: '⇄',
    baseSolveSec: { easy: 4.2, normal: 7.5, hard: 11.5 },
  },
  getNet: {
    label: 'Network Addr',
    short: 'Calculate the network address from an IP/CIDR block',
    category: 'network',
    icon: '⊞',
    baseSolveSec: { easy: 4.8, normal: 6.5, hard: 11.0 },
  },
  broadcast: {
    label: 'Broadcast Addr',
    short: 'Calculate the broadcast address from an IP/CIDR block',
    category: 'network',
    icon: '◉',
    baseSolveSec: { easy: 5.0, normal: 6.8, hard: 11.5 },
  },
  xor: {
    label: 'Bitwise XOR',
    short: 'Compute decimal bitwise XOR of two integers',
    category: 'math',
    icon: '⊕',
    baseSolveSec: { easy: 4.8, normal: 8.5, hard: 12.5 },
  },
};

const GAME_PRESETS = [
  {
    id: 'party',
    name: 'Party Mix',
    desc: 'Fast, visual & zero-math — great for any crowd',
    types: ['fastType', 'hexMatrix', 'cipherCrack', 'portKnock', 'phishHunter', 'packetSniffer', 'accessControl'],
  },
  {
    id: 'hacker',
    name: 'Full Cyberdeck',
    desc: 'Every challenge in rotation',
    types: Object.keys(CHALLENGE_META),
  },
  {
    id: 'reflex',
    name: 'Tactile & Reflex',
    desc: 'Dials, grids, drags & speed typing',
    types: ['fastType', 'hexMatrix', 'cipherCrack', 'portKnock', 'gitReparent'],
  },
  {
    id: 'secops',
    name: 'SOC Analyst',
    desc: 'Phishing, packets, IAM policies & hashes',
    types: ['phishHunter', 'packetSniffer', 'accessControl', 'hashHunt', 'gitReparent', 'cipherCrack'],
  },
  {
    id: 'sysadmin',
    name: 'Sysadmin Math',
    desc: 'Subnets, base conversions & bitwise ops',
    types: ['getNet', 'broadcast', 'convert', 'xor', 'hashHunt'],
  },
];

// ---- generators ----------------------------------------------------------

const generators = {
  fastType(difficulty, settings) {
    const count = cfg(difficulty, settings).words;
    const words = [];
    while (words.length < count) {
      const w = pick(WORD_POOL);
      if (words[words.length - 1] !== w) words.push(w);
    }
    const phrase = words.join(' ');
    return {
      type: 'fastType',
      prompt: `Execute command sequence:`,
      answer: phrase,
      hint: 'Type the exact phrase and press Enter.',
      data: { phrase },
    };
  },

  hexMatrix(difficulty, settings) {
    const c = cfg(difficulty, settings);
    const size = c.matrixSize;
    const seqLen = Math.min(c.matrixSeq, size * size);
    const total = size * size;
    const used = new Set();
    const grid = [];
    while (grid.length < total) {
      const byte = rand(255).toString(16).toUpperCase().padStart(2, '0');
      if (!used.has(byte)) {
        used.add(byte);
        grid.push(byte);
      }
    }
    const indices = shuffle(Array.from({ length: total }, (_, i) => i)).slice(0, seqLen);
    const sequence = indices.map((i) => grid[i]);
    return {
      type: 'hexMatrix',
      prompt: `Breach memory sequence in order:`,
      answer: sequence.join('-'),
      hint: 'Click each target hex byte in the memory grid in order.',
      data: { grid, size, sequence },
    };
  },

  cipherCrack(difficulty, settings) {
    const tier = DIFFICULTIES.includes(difficulty) ? difficulty : 'normal';
    const maxShift = Math.max(2, Math.min(25, cfg(tier, settings).cipherShiftMax));
    const plaintext = pick(CIPHER_PHRASES[tier]);
    const shift = 1 + rand(maxShift - 1); // 1..maxShift, never 0
    const ciphertext = caesarShift(plaintext, shift);
    return {
      type: 'cipherCrack',
      prompt: 'Intercepted cipher — rotate shift until readable:',
      answer: plaintext,
      hint: 'Slide the ROT offset (or press ←/→) until English appears, then hit Decrypt.',
      data: { ciphertext, maxShift, _shift: shift },
    };
  },

  getNet(difficulty, settings) {
    const ip = randIp();
    const cidr = pick(cfg(difficulty, settings).cidrs);
    const mask = maskOctets(cidr);
    const network = ip.map((o, i) => o & mask[i]);
    return {
      type: 'getNet',
      prompt: `Network address of  ${ip.join('.')}/${cidr}  ?`,
      answer: network.join('.'),
      hint: 'AND the IP with the netmask.',
    };
  },

  broadcast(difficulty, settings) {
    const ip = randIp();
    const cidr = pick(cfg(difficulty, settings).cidrs);
    const mask = maskOctets(cidr);
    const bcast = ip.map((o, i) => (o & mask[i]) | (~mask[i] & 255));
    return {
      type: 'broadcast',
      prompt: `Broadcast address of  ${ip.join('.')}/${cidr}  ?`,
      answer: bcast.join('.'),
      hint: 'Set all host bits to 1.',
    };
  },

  hexToDec(difficulty, settings) {
    const n = rand(cfg(difficulty, settings).maxNum);
    return {
      type: 'hexToDec',
      prompt: `Convert hex  0x${n.toString(16).toUpperCase()}  to decimal:`,
      answer: String(n),
      hint: 'Tip: calc.exe has a PROG mode for instant HEX/DEC/BIN.',
    };
  },

  decToHex(difficulty, settings) {
    const n = rand(cfg(difficulty, settings).maxNum);
    return {
      type: 'decToHex',
      prompt: `Convert decimal  ${n}  to hex (no 0x prefix):`,
      answer: n.toString(16),
      hint: '10=A, 11=B … 15=F (or use calc.exe PROG mode).',
    };
  },

  binToDec(difficulty, settings) {
    const bits = cfg(difficulty, settings).bits;
    const n = rand(Math.pow(2, bits) - 1);
    return {
      type: 'binToDec',
      prompt: `Convert binary  ${n.toString(2).padStart(bits, '0')}  to decimal:`,
      answer: String(n),
      hint: 'Each bit doubles from the right: 1, 2, 4, 8 …',
    };
  },

  portKnock(difficulty, settings) {
    const { knockPorts: count, knockOffset } = cfg(difficulty, settings);
    const ports = Array.from({ length: count }, () => 1 + rand(9998));
    return {
      type: 'portKnock',
      prompt: `Knock ports in order:  ${ports.join(' → ')}`,
      answer: ports.join('-'),
      hint: 'Spin the dial, scroll wheel, or use ←/→ (Shift = ±10), then Enter to knock.',
      data: { ports, knockOffset },
    };
  },

  xor(difficulty, settings) {
    const max = cfg(difficulty, settings).xorMax;
    const a = rand(max);
    const b = rand(max);
    return {
      type: 'xor',
      prompt: `Compute  ${a} XOR ${b}  (decimal):`,
      answer: String(a ^ b),
      hint: 'Bits differ -> 1 (calc.exe PROG mode has XOR!).',
    };
  },

  gitReparent(difficulty, settings) {
    const { commits: n, prefix: plen } = cfg(difficulty, settings).reparent;
    const SHA_LEN = 10;
    const commits = [];
    const seenPrefix = new Set();
    for (let i = 0; i < n; i++) {
      let sha;
      do {
        sha = randSha(SHA_LEN);
      } while (seenPrefix.has(sha.slice(0, plen)));
      seenPrefix.add(sha.slice(0, plen));
      commits.push({ sha, message: pick(COMMIT_MSGS) });
    }
    const target = commits[rand(n - 1)];
    const prefix = target.sha.slice(0, plen);
    return {
      type: 'gitReparent',
      prompt: `Move HEAD to commit starting with  ${prefix}`,
      answer: target.sha,
      hint: 'Drag the HEAD badge onto the matching commit (or double-click it).',
      data: { commits, prefix },
    };
  },

  phishHunter(difficulty, settings) {
    const tier = DIFFICULTIES.includes(difficulty) ? difficulty : 'normal';
    const count = cfg(tier, settings).phishCount || 2;
    const set = pick(PHISH_SETS.filter((entry) => entry.tier === tier));
    const role = pick(['IT', 'HR', 'Security', 'Support', 'Billing']);
    const names = shuffle(FIRST_NAMES).slice(0, count);
    const phishEmail = `${names[0]}${set.phish}`;
    const senders = [
      { id: 's0', name: `${set.brand} ${role}`, email: phishEmail },
      ...names.slice(1).map((n, idx) => ({
        id: `s${idx + 1}`,
        name: `${set.brand} ${role}`,
        email: `${n}${set.legit}`,
      })),
    ];
    return {
      type: 'phishHunter',
      prompt: 'Which sender is spoofed? Report them!',
      answer: phishEmail,
      hint: `Claims to be from ${set.brand} ${role}. Inspect the domain carefully.`,
      data: {
        senders: shuffle(senders),
        subject: pick([
          'Password reset required',
          'Unusual sign-in detected',
          'Urgent security review needed',
          'Action required: MFA expiring',
        ]),
      },
    };
  },

  packetSniffer(difficulty, settings) {
    const count = cfg(difficulty, settings).choices;
    const normal = [
      ['10.0.0.12', '10.0.0.1', 'DNS', 'query api.internal'],
      ['10.0.0.44', '10.0.0.8', 'HTTPS', 'GET /status'],
      ['10.0.0.16', '10.0.0.2', 'NTP', 'clock sync'],
      ['10.0.0.37', '10.0.0.9', 'SSH', 'key exchange'],
      ['10.0.0.25', '10.0.0.5', 'HTTPS', 'POST /metrics'],
      ['10.0.0.63', '10.0.0.7', 'SMTP', 'relay health check'],
      ['10.0.0.19', '10.0.0.4', 'HTTPS', 'GET /healthz'],
    ];
    const incidents = [
      {
        prompt: 'Packet capture live. Which flow is exfiltrating data?',
        hint: 'Look for an external destination with a huge outbound transfer.',
        packet: (host) => ({
          id: 'pkt-x',
          src: host,
          dst: `${rand(199) + 20}.${rand(255)}.${rand(255)}.${rand(255)}`,
          protocol: 'HTTPS',
          detail: `POST /archive.zip · ${(24 + rand(65)).toFixed(1)} MB`,
        }),
      },
      {
        prompt: 'SOC alert: find the port scan mapping your network.',
        hint: 'A scan hits many destination ports from one source in a burst.',
        packet: (host) => ({
          id: 'pkt-x',
          src: `${rand(199) + 20}.${rand(255)}.${rand(255)}.${rand(255)}`,
          dst: host,
          protocol: 'TCP',
          detail: 'SYN ports 22, 80, 443, 3306',
        }),
      },
      {
        prompt: 'DNS telemetry flagged a tunnel. Which query should be blocked?',
        hint: 'DNS tunnels smuggle data inside long random subdomains.',
        packet: (host) => ({
          id: 'pkt-x',
          src: host,
          dst: '10.0.0.1',
          protocol: 'DNS',
          detail: `${randSha(18)}.sync-check.net`,
        }),
      },
      {
        prompt: 'Find the command-and-control beacon in this capture.',
        hint: 'Beacons repeat at a fixed interval to an unknown external IP.',
        packet: (host) => ({
          id: 'pkt-x',
          src: host,
          dst: `${rand(199) + 20}.${rand(255)}.${rand(255)}.${rand(255)}`,
          protocol: 'HTTPS',
          detail: 'POST /checkin · every 60s',
        }),
      },
    ];
    const incident = pick(incidents);
    const safePackets = shuffle(normal).slice(0, count - 1);
    const raw = [
      ...safePackets.map((p) => ({ src: p[0], dst: p[1], protocol: p[2], detail: p[3], isBad: false })),
      { ...incident.packet(`10.0.0.${50 + rand(180)}`), isBad: true },
    ];
    const mixed = shuffle(raw).map((p, idx) => ({
      id: `flow-${idx}`,
      src: p.src,
      dst: p.dst,
      protocol: p.protocol,
      detail: p.detail,
      _isBad: p.isBad,
    }));
    const bad = mixed.find((p) => p._isBad);
    const packets = mixed.map(({ _isBad, ...pub }) => pub);
    return {
      type: 'packetSniffer',
      prompt: incident.prompt,
      answer: bad.id,
      hint: incident.hint,
      data: { packets },
    };
  },

  accessControl(difficulty, settings) {
    const count = cfg(difficulty, settings).choices;
    const scenarios = [
      {
        prompt: 'Grant deploy-bot only access needed to ship releases.',
        hint: 'Least privilege: enough permission for production deploys, nothing more.',
        correct: { id: 'deploy', title: 'Deploy token', scope: 'production deploys', access: 'deploy only' },
        distractors: [
          { id: 'admin', title: 'Admin everywhere', scope: '*', access: 'read · write · delete' },
          { id: 'repo', title: 'Repository write', scope: 'all repositories', access: 'read · write' },
          { id: 'shell', title: 'Shell access', scope: 'production hosts', access: 'interactive shell' },
          { id: 'read', title: 'Read-only token', scope: 'production deploys', access: 'read only' },
        ],
      },
      {
        prompt: 'Give log-bot access needed to collect system logs.',
        hint: 'It needs read access to /var/log, not host control or secrets.',
        correct: { id: 'logs', title: 'Log reader', scope: '/var/log only', access: 'read only' },
        distractors: [
          { id: 'root', title: 'Root shell', scope: 'all production hosts', access: 'interactive shell' },
          { id: 'secrets', title: 'Secret manager', scope: 'all application secrets', access: 'read · write' },
          { id: 'write', title: 'Log editor', scope: '/var/log only', access: 'read · write' },
          { id: 'cluster', title: 'Cluster admin', scope: 'entire cluster', access: 'admin' },
        ],
      },
      {
        prompt: 'Give backup-bot only access needed to create DB backups.',
        hint: 'Backups need snapshot permission on production DB, not writes.',
        correct: { id: 'snapshot', title: 'Snapshot role', scope: 'production database', access: 'backup only' },
        distractors: [
          { id: 'dbadmin', title: 'Database admin', scope: 'production database', access: 'read · write · delete' },
          { id: 'restore', title: 'Restore role', scope: 'production database', access: 'restore only' },
          { id: 'bucket', title: 'Storage admin', scope: 'all backup buckets', access: 'read · write · delete' },
          { id: 'readonly', title: 'Database reader', scope: 'production database', access: 'read only' },
        ],
      },
      {
        prompt: 'Give incident analyst access needed to investigate incident #4821.',
        hint: 'Time-limited, read-only access scoped to incident #4821.',
        correct: { id: 'case', title: 'Case investigator', scope: 'incident #4821', access: 'read only · 8 hours' },
        distractors: [
          { id: 'allcases', title: 'Global case admin', scope: 'every incident', access: 'read · write · delete' },
          { id: 'prod', title: 'Production shell', scope: 'all production hosts', access: 'interactive shell' },
          { id: 'permanent', title: 'Permanent analyst', scope: 'incident #4821', access: 'read only · no expiry' },
          { id: 'mutate', title: 'Case editor', scope: 'incident #4821', access: 'read · write' },
        ],
      },
    ];
    const scenario = pick(scenarios);
    const correct = scenario.correct;
    const scopeTraps = Math.random() < 0.5 ? makeScopeTraps(correct, scenario.prompt) : [];
    const distractors = [
      ...scopeTraps,
      ...shuffle(scenario.distractors).slice(0, Math.max(0, count - 1 - scopeTraps.length)),
    ];
    const mixed = shuffle([...distractors, correct]).map((opt, idx) => ({
      id: `pol-${idx}`,
      title: opt.title,
      scope: opt.scope,
      access: opt.access,
      _isCorrect: opt.id === correct.id,
    }));
    const winner = mixed.find((o) => o._isCorrect);
    const options = mixed.map(({ _isCorrect, ...pub }) => pub);
    return {
      type: 'accessControl',
      prompt: scenario.prompt,
      answer: winner.id,
      hint: scenario.hint,
      data: { options },
    };
  },

  hashHunt(difficulty, settings) {
    const count = cfg(difficulty, settings).choices;
    const prefix = randSha(cfg(difficulty, settings).hashPrefix);
    const correctDigest = `${prefix}${randSha(64 - prefix.length)}`;
    const raw = [{ digest: correctDigest, isCorrect: true }];
    while (raw.length < count) {
      let digest;
      // On normal/hard, make some near-miss distractors share the first 1-3 chars
      if (difficulty !== 'easy' && Math.random() < 0.65 && prefix.length > 2) {
        const shared = 1 + rand(Math.min(3, prefix.length - 2));
        do {
          digest = prefix.slice(0, shared) + randSha(64 - shared);
        } while (digest.startsWith(prefix));
      } else {
        do {
          digest = randSha(64);
        } while (digest.startsWith(prefix));
      }
      raw.push({ digest, isCorrect: false });
    }
    const mixed = shuffle(raw).map((o, idx) => ({
      id: `dig-${idx}`,
      digest: o.digest,
      _isCorrect: o.isCorrect,
    }));
    const winner = mixed.find((o) => o._isCorrect);
    const options = mixed.map(({ _isCorrect, ...pub }) => pub);
    return {
      type: 'hashHunt',
      prompt: `Verify release SHA-256 starting with  ${prefix}`,
      answer: winner.id,
      hint: 'Watch for near-misses — every prefix character must match.',
      data: { options, prefix },
    };
  },
};

function makeScopeTraps(correct, prompt) {
  const isIncident = prompt.includes('incident analyst');
  const isLogs = prompt.includes('log-bot');
  const isBackup = prompt.includes('backup-bot');
  const label = correct.title;
  const action = correct.access;
  if (isIncident) {
    return [
      { id: 'scope-all-incidents', title: label, scope: 'all incidents', access: action },
      { id: 'scope-wrong-case', title: label, scope: 'incident #4819', access: action },
    ];
  }
  if (isLogs) {
    return [
      { id: 'scope-all-hosts', title: label, scope: 'all host files', access: action },
      { id: 'scope-prod-secrets', title: label, scope: '/run/secrets', access: action },
    ];
  }
  if (isBackup) {
    return [
      { id: 'scope-all-databases', title: label, scope: 'all production databases', access: action },
      { id: 'scope-staging-db', title: label, scope: 'staging database', access: action },
    ];
  }
  return [
    { id: 'scope-all-environments', title: label, scope: 'all environments', access: action },
    { id: 'scope-staging', title: label, scope: 'staging deploys', access: action },
  ];
}

const CONVERSION_TYPES = ['hexToDec', 'decToHex', 'binToDec'];
const ALL_TYPES = Object.keys(CHALLENGE_META);

function normalize(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/^0x/, '');
}

function makeChallenge(type, difficulty = 'normal', conversionTypes = CONVERSION_TYPES, settings = {}) {
  const t = type && ALL_TYPES.includes(type) ? type : pick(ALL_TYPES);
  const d = DIFFICULTIES.includes(difficulty) ? difficulty : 'normal';
  const enabledConversions = (conversionTypes || CONVERSION_TYPES).filter((c) => CONVERSION_TYPES.includes(c));
  const c = t === 'convert'
    ? generators[pick(enabledConversions.length ? enabledConversions : CONVERSION_TYPES)](d, settings)
    : generators[t](d, settings);
  return {
    id: `${t}-${rand(1e9)}`,
    type: c.type,
    gameType: t, // canonical rotation key (e.g. 'convert' for hexToDec/decToHex/binToDec)
    difficulty: d,
    prompt: c.prompt,
    hint: c.hint,
    ...(c.data || {}),
    _answer: c.answer,
  };
}

function checkAnswer(challenge, value) {
  return normalize(challenge._answer) === normalize(value);
}

module.exports = {
  makeChallenge,
  checkAnswer,
  ALL_TYPES,
  CONVERSION_TYPES,
  DIFFICULTIES,
  DIFFICULTY_CONFIG,
  CHALLENGE_META,
  GAME_PRESETS,
  normalize,
};
