const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function signingKey() {
  if (process.env.SAVE_SECRET) return process.env.SAVE_SECRET;
  const dir = path.resolve(__dirname, '../data');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'save.key');
  try {
    fs.writeFileSync(file, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  const key = fs.readFileSync(file);
  if (key.length !== 32) throw Error('Invalid save.key');
  return key;
}

const key = signingKey();
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const header = encode({ alg: 'HS256', typ: 'JWT' });
const mac = data => crypto.createHmac('sha256', key).update(data).digest('base64url');
function sign(profile) {
  const data = header + '.' + encode(profile);
  return data + '.' + mac(data);
}

function verify(token) {
  if (typeof token !== 'string' || token.length > 130000) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== header) return null;
  const signature = Buffer.from(parts[2]);
  const expected = Buffer.from(mac(header + '.' + parts[1]));
  if (signature.length !== expected.length || !crypto.timingSafeEqual(signature, expected)) return null;
  const profile = JSON.parse(Buffer.from(parts[1], 'base64url'));
  if (profile.version !== 1) return null;
  // Carry over the retired global chat track, including its daily cutoff.
  if (profile.loungeDays !== undefined) {
    profile.multiplayerDays = profile.loungeDays;
    if (profile.last_loungeDays) profile.last_multiplayerDays = profile.last_loungeDays;
    delete profile.loungeDays;
    delete profile.last_loungeDays;
  }
  return profile;
}

// Keep existing tier IDs and names stable when adding cosmetics.
const cosmetics = {
  clears: {
    1: { id: 'first', name: 'First breach', slot: 'shader', item: 'Aurora' },
    10: { id: 'ten', name: 'Packet storm', slot: 'effect', item: 'Sparks' },
    50: { id: 'fifty', name: 'Veteran', slot: 'badge', item: '✦' },
    100: { slot: 'shader', item: 'Copper' },
    10000: { id: 'infinity', name: 'Infinite loop', slot: 'badge', item: '∞' },
  },
  wins: {
    1: { id: 'win', name: 'Crowned', slot: 'badge', item: '♛' },
    5: { id: 'five', name: 'High voltage', slot: 'shader', item: 'Solar' },
    100: { id: 'diamond', name: 'Diamond league', slot: 'badge', item: '◆' },
  },
  streak: {
    3: { id: 'triple', name: 'On fire', slot: 'effect', item: 'Shockwave' },
    7: { slot: 'effect', item: 'Echo' },
  },
  perfect: { 1: { slot: 'shader', item: 'Glacier' } },
  days: { 30: { id: 'orbit', name: 'In orbit', slot: 'badge', item: '☾' } },
  roomDays: { 5: { slot: 'badge', item: '⌁', label: 'Relay' } },
  sportsmanship: { 7: { id: 'handshake', name: 'Good sport', slot: 'badge', item: '☮' } },
  hostDays: { 3: { slot: 'badge', item: '⌘', label: 'Switchboard' } },
  practice: {
    1: { slot: 'badge', item: '⌬', label: 'Cadet' },
    10: { slot: 'shader', item: 'Terminal' },
  },
  variety: { 13: { id: 'spectrum', name: 'Full spectrum', slot: 'shader', item: 'Prism' } },
  hard: { 10: { slot: 'effect', item: 'Glitch' } },
  quick: { 25: { slot: 'effect', item: 'Scanline' } },
  dailyStreak: { 7: { slot: 'shader', item: 'Ultraviolet' } },
  botWins: { 1: { slot: 'badge', item: '⚙︎', label: 'Machine breaker' } },
  closeWins: { 5: { slot: 'effect', item: 'Starburst' } },
  comeback: { 5: { id: 'phoenix', name: 'Phoenix', slot: 'badge', item: '⚡' } },
};

function tiers(stat, title, goals) {
  return goals.map((goal, index) => ({
    id: stat + '-' + goal,
    name: title + ' ' + (index + 1),
    stat,
    goal,
    tier: index + 1,
    ...cosmetics[stat]?.[goal],
  }));
}

const rewards = [
  ...tiers('clears', 'Codebreaker', [1, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]),
  ...tiers('wins', 'Champion', [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]),
  ...tiers('streak', 'Unstoppable', [3, 5, 7, 10, 15, 20, 25, 30, 40, 50]),
  ...tiers('perfect', 'Clean sweep', [1, 5, 10, 25, 50, 100, 250, 500, 1000]),
  ...tiers('days', 'Regular', [2, 7, 14, 30, 60, 90, 180, 365, 730]),

  ...tiers('multiplayerDays', 'Multiplayer regular', [1, 5, 15, 30, 100, 365]),
  ...tiers('roomDays', 'Team chat', [1, 5, 15, 30, 100, 365]),
  ...tiers('sportsmanship', 'Good sport', [1, 3, 7, 30, 100]),
  ...tiers('hostDays', 'Party planner', [1, 3, 10, 30, 100]),
  ...tiers('party', 'Full house', [2, 3, 4, 6, 8]),

  ...tiers('practice', 'Warm-up', [1, 10, 50, 100, 500, 1000]),
  ...tiers('variety', 'All-rounder', [3, 5, 8, 10, 13]),
  ...tiers('hard', 'Hard mode', [1, 10, 50, 100, 500, 1000, 5000]),
  ...tiers('quick', 'Quick draw', [5, 25, 100, 500, 1000, 5000]),
  ...tiers('dailyStreak', 'Daily ritual', [2, 3, 7, 14, 30, 60, 100, 365]),

  ...tiers('versus', 'Rivalry', [1, 5, 25, 100, 500, 1000]),
  ...tiers('botWins', 'Machine breaker', [1, 5, 25, 100, 500]),
  ...tiers('closeWins', 'Photo finish', [1, 5, 10, 25, 100]),
  ...tiers('marathons', 'Marathon', [1, 5, 10, 25, 100]),
  ...tiers('comeback', 'Against the odds', [2, 3, 5, 7, 10, 15, 20]),
];

const stats = new Set(rewards.map(r => r.stat));

function updateAchievements(profile) {
  for (const stat of stats) profile[stat] ??= 0;
  profile.gameTypes ??= [];
  profile.earned = rewards.filter(r => profile[r.stat] >= r.goal).map(r => r.id);
}

function markDay(profile, stat, today) {
  const key = 'last_' + stat;
  if (profile[key] === today) return false;
  profile[key] = today;
  profile[stat]++;
  return true;
}

function utcDay() {
  return new Date().toISOString().slice(0, 10);
}

function fresh() {
  return { version: 1, clears: 0, wins: 0, streak: 0, earned: [], gear: {},
    theme: 'matrix', muted: false, handle: '', presets: [] };
}

function configure(p, patch) {
  if (!patch || typeof patch !== 'object') return;
  if (typeof patch.handle === 'string') p.handle = patch.handle.slice(0, 64);
  if (typeof patch.muted === 'boolean') p.muted = patch.muted;
  if (['matrix','amber','ice','synth'].includes(patch.theme)) p.theme = patch.theme;
  if (Array.isArray(patch.presets) && Buffer.byteLength(JSON.stringify(patch.presets)) <= 80000 &&
      patch.presets.every(x => typeof x?.name === 'string' && Array.isArray(x.types) &&
        Array.isArray(x.conversionTypes) && Number.isFinite(Number(x.target)) && Number.isFinite(Number(x.concurrent)))) {
    p.presets = patch.presets;
  }
  const reward = rewards.find(r => r.slot && r.id === patch.toggle && p.earned.includes(r.id));
  if (reward) {
    const { slot, item } = reward;
    p.gear[slot] = p.gear[slot] === item ? '' : item;
  }
}

function attach(socket, room, limiter) {
  const { token, legacy } = socket.handshake.auth;
  let profile = verify(token);
  const invalid = !!token && !profile;
  if (!profile) {
    profile = fresh();
    if (!token) configure(profile, legacy);
  }
  let first = true;
  function publish(error = '', imported = false) {
    updateAchievements(profile);
    socket.emit('profile', { profile, token: sign(profile), rewards: first ? rewards : undefined, error, imported, invalid: invalid && first });
  }
  function refresh() {
    const r = room();
    const player = r?.players.get(socket.id);
    if (player) {
      player.gear = profile.gear;
      r.broadcastState();
    }
  }
  publish(invalid ? 'Local save failed verification. Starting a new profile.' : '');
  first = false;
  socket.on('importSave', token => {
    if (!limiter.allow()) return publish('Too many changes. Please retry.');
    const next = verify(token);
    if (!next || room()) return publish('Import failed. Choose a valid save from this server on the home screen.');
    profile = next;
    publish('Save imported.', true);
  });
  socket.on('preferences', patch => {
    if (!limiter.allow()) return publish('Too many changes. Please retry.');
    configure(profile, patch);
    if (patch?.toggle) refresh();
    publish(patch?.presets && profile.presets !== patch.presets ? 'Could not save presets. Check size and format.' : '');
  });
  return {
    get gear() { return profile.gear; },
    chat(goodGame = false) {
      const today = utcDay();
      const changed = markDay(profile, 'roomDays', today);
      const sport = goodGame && markDay(profile, 'sportsmanship', today);
      if (changed || sport) publish();
    },
    practice() {
      profile.practice++;
      publish();
    },
    clear({ streak, wrong, solved, deficit = 0 }, won, challenge, match) {
      const today = utcDay();
      if (profile.lastDay !== today) {
        const consecutive = Date.parse(today) - Date.parse(profile.lastDay) === 86400000;
        profile.dayRun = consecutive ? (profile.dayRun || 1) + 1 : 1;
        profile.dailyStreak = Math.max(profile.dailyStreak, profile.dayRun);
        profile.days++;
        profile.lastDay = today;
      }
      if (won && solved >= 5 && wrong === 0) profile.perfect++;
      profile.clears++;
      if (challenge) {
        if (!profile.gameTypes.includes(challenge.gameType)) profile.gameTypes.push(challenge.gameType);
        profile.variety = profile.gameTypes.length;
        if (challenge.difficulty === 'hard') profile.hard++;
        if (Date.now() - challenge.openedAt < 5000) profile.quick++;
      }
      const humans = match?.humanCount() || 1;
      if (humans > 1) {
        markDay(profile, 'multiplayerDays', today);
        profile.party = Math.max(profile.party, humans);
        if (match.hostId === socket.id) markDay(profile, 'hostDays', today);
      }
      if (won) {
        profile.wins++;
        profile.comeback = Math.max(profile.comeback, deficit);
        if (humans > 1) profile.versus++;
        if (solved >= 25) profile.marathons++;
        const opponents = match?.lastMatchStats.standings.filter(p => p.id !== socket.id) || [];
        if (opponents.some(p => p.isBot && p.tier === 'hard')) profile.botWins++;
        if (solved >= 5 && opponents.some(p => p.score === solved - 1)) profile.closeWins++;
      }
      profile.streak = Math.max(profile.streak, streak);
      publish();
    }
  };
}
module.exports = { attach };
