const {
  makeChallenge,
  checkAnswer,
  ALL_TYPES,
  CONVERSION_TYPES,
  DIFFICULTIES,
  GAME_PRESETS,
} = require('./challenges');
const { BOT_TIERS, pickBotName, estimateBotSolveMs, randomQuip } = require('./bots');

const REFILL_DELAY_MS = 1400;
const MAX_BOTS = 5;
const TUTORIAL_SKIP_MS = 5000;

function makeStats() {
  return {
    solved: 0,
    wrong: 0,
    deficit: 0,
    streak: 0,
    bestStreak: 0,
    totalSolveMs: 0,
    fastestMs: null,
  };
}

class Room {
  constructor(code, io) {
    this.code = code;
    this.io = io;
    // id -> { id, name, score, isBot, tier, stats }
    this.players = new Map();
    this.hostId = null;
    this.tutorial = null;
    this.state = 'lobby'; // lobby | playing | over
    this.public = false;
    this.config = {
      targetScore: 7,
      concurrent: 3,
      types: GAME_PRESETS[0].types, // Party Mix default — approachable & fun!
      conversionTypes: CONVERSION_TYPES,
      difficultySettings: {},
      gameDifficulties: {},
      difficulty: 'normal',
    };
    this.active = new Map(); // challengeId -> { ...challenge, openedAt }
    this.timers = new Set(); // refill timers
    this.botTimers = new Map(); // challengeId -> Set<timeout>
    this.winner = null;
    this.lastMatchStats = null;
    this.matchFastest = null; // { playerId, playerName, type, ms }
    this.totalSolves = 0;
    this.chat = [];
    this.chatSeq = 0;
    this.botSeq = 0;
    this.onGameEnded = null;
    this.lastWinnerId = null; // tracks consecutive solves across windows for streaks
  }

  addChat({ socketId, botName, text, system }) {
    let name = null;
    let senderId = null;
    let isBot = false;

    if (!system) {
      if (botName) {
        name = botName;
        isBot = true;
      } else {
        const player = this.players.get(socketId);
        if (!player) return;
        name = player.name;
        senderId = socketId;
      }
    }

    const msg = {
      id: ++this.chatSeq,
      senderId,
      name,
      text,
      ts: Date.now(),
      system: !!system,
      isBot,
    };
    this.chat.push(msg);
    if (this.chat.length > 60) this.chat.shift();
    this.io.to(this.code).emit('chatMessage', msg);
  }

  humanCount() {
    let n = 0;
    for (const p of this.players.values()) if (!p.isBot) n++;
    return n;
  }

  botCount() {
    let n = 0;
    for (const p of this.players.values()) if (p.isBot) n++;
    return n;
  }

  isEmpty() {
    return this.humanCount() === 0;
  }

  addPlayer(socketId, name) {
    this.players.set(socketId, {
      id: socketId,
      name,
      score: 0,
      isBot: false,
      tier: null,
      stats: makeStats(),
    });
    if (!this.hostId) this.hostId = socketId;
  }

  removePlayer(socketId) {
    this.players.delete(socketId);
    if (socketId === this.hostId) {
      this.hostId = null;
      for (const p of this.players.values()) {
        if (!p.isBot) {
          this.hostId = p.id;
          break;
        }
      }
    }
    if (this.tutorial) {
      this.tutorial.progress.delete(socketId);
      this.finishTutorialIfReady();
    }
  }

  startTutorial(config) {
    if (this.state === 'playing' || this.isEmpty()) return;
    this.applyConfig(config);
    const steps = [...new Set(this.config.types)].flatMap((type) =>
      type === 'convert'
        ? [...new Set(this.config.conversionTypes)].map((direction) => ({ type, direction }))
        : [{ type }]
    );
    this.tutorial = { steps, progress: new Map() };
    this.state = 'playing';
    this.winner = null;
    this.lastMatchStats = null;
    for (const player of this.players.values()) {
      if (!player.isBot) this.tutorial.progress.set(player.id, { index: 0 });
    }
    this.broadcastState();
    for (const playerId of this.tutorial.progress.keys()) this.sendTutorialStep(playerId);
  }

  joinTutorial(playerId) {
    this.tutorial.progress.set(playerId, { index: 0 });
    this.sendTutorialStep(playerId);
  }

  sendTutorialStep(playerId) {
    const { steps, progress } = this.tutorial;
    const entry = progress.get(playerId);
    const step = steps[entry.index];
    if (step) {
      const { type, direction } = step;
      entry.challenge = makeChallenge(
        type,
        this.config.gameDifficulties[type] || this.config.difficulty,
        direction ? [direction] : this.config.conversionTypes,
        this.config.difficultySettings[type]
      );
      entry.openedAt = Date.now();
    } else {
      entry.challenge = null;
    }
    this.io.to(playerId).emit('tutorialStep', {
      index: entry.index,
      total: steps.length,
      challenge: entry.challenge ? Room.safe(entry.challenge) : null,
      skipAfterMs: TUTORIAL_SKIP_MS,
    });
  }

  advanceTutorial(playerId, challengeId, { value, skip }) {
    const entry = this.tutorial?.progress.get(playerId);
    if (!entry?.challenge || entry.challenge.id !== challengeId) return 'closed';
    if (skip) {
      if (Date.now() - entry.openedAt < TUTORIAL_SKIP_MS) return 'tooEarly';
    } else if (!checkAnswer(entry.challenge, value)) {
      return 'wrong';
    }
    entry.index++;
    this.sendTutorialStep(playerId);
    this.finishTutorialIfReady();
    return 'correct';
  }

  finishTutorialIfReady() {
    const { steps, progress } = this.tutorial;
    if ([...progress.values()].every((entry) => entry.index === steps.length)) {
      this.stop();
      if (!this.isEmpty()) this.addChat({ system: true, text: 'Tutorial complete' });
    }
  }

  addBot(tier = 'normal') {
    if (this.botCount() >= MAX_BOTS) return null;
    const validTier = BOT_TIERS[tier] ? tier : 'normal';
    const existingNames = [...this.players.values()].map((p) => p.name);
    const name = pickBotName(existingNames);
    const id = `bot-${++this.botSeq}-${Math.floor(Math.random() * 9999)}`;
    const bot = {
      id,
      name,
      score: 0,
      isBot: true,
      tier: validTier,
      stats: makeStats(),
    };
    this.players.set(id, bot);
    this.addChat({
      system: true,
      text: `${name} [CPU · ${BOT_TIERS[validTier].label}] joined`,
    });
    this.broadcastState();
    return bot;
  }

  removeBot(botId) {
    const bot = this.players.get(botId);
    if (!bot || !bot.isBot) return false;
    this.players.delete(botId);
    this.addChat({ system: true, text: `${bot.name} [CPU] disconnected` });
    this.broadcastState();
    return true;
  }

  setBotTier(botId, tier) {
    const bot = this.players.get(botId);
    if (!bot || !bot.isBot || !BOT_TIERS[tier]) return false;
    bot.tier = tier;
    this.broadcastState();
    return true;
  }

  scoreboard() {
    return [...this.players.values()]
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        gear: p.gear,
        isHost: p.id === this.hostId,
        isBot: !!p.isBot,
        tier: p.tier || null,
        streak: p.stats ? p.stats.streak : 0,
      }))
      .sort((a, b) => b.score - a.score || (a.isBot === b.isBot ? 0 : a.isBot ? 1 : -1));
  }

  snapshot() {
    return {
      code: this.code,
      state: this.state,
      tutorial: !!this.tutorial,
      public: this.public,
      hostId: this.hostId,
      config: this.config,
      players: this.scoreboard(),
      winner: this.winner,
      lastMatchStats: this.lastMatchStats,
    };
  }

  broadcastState() {
    this.io.to(this.code).emit('roomState', this.snapshot());
  }

  static safe(challenge) {
    const out = {};
    for (const [k, v] of Object.entries(challenge)) {
      if (!k.startsWith('_')) out[k] = v;
    }
    return out;
  }

  openChallenges() {
    return [...this.active.values()].map(Room.safe);
  }

  clearChallengeBotTimers(challengeId) {
    const set = this.botTimers.get(challengeId);
    if (!set) return;
    for (const t of set) clearTimeout(t);
    this.botTimers.delete(challengeId);
  }

  clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const set of this.botTimers.values()) {
      for (const t of set) clearTimeout(t);
    }
    this.botTimers.clear();
  }

  applyConfig(config = {}) {
    this.config = {
      targetScore: clampInt(config.targetScore, 1, 50, this.config.targetScore),
      concurrent: clampInt(config.concurrent, 1, 6, this.config.concurrent),
      types: validTypes(config.types) || this.config.types,
      conversionTypes: validConversionTypes(config.conversionTypes) || this.config.conversionTypes,
      difficultySettings:
        config.difficultySettings !== undefined
          ? validDifficultySettings(config.difficultySettings)
          : this.config.difficultySettings,
      gameDifficulties:
        config.gameDifficulties !== undefined
          ? validGameDifficulties(config.gameDifficulties)
          : this.config.gameDifficulties,
      difficulty: DIFFICULTIES.includes(config.difficulty)
        ? config.difficulty
        : this.config.difficulty,
    };
  }

  updateConfig(config = {}) {
    if (this.state === 'playing') return;
    this.applyConfig(config);
    this.broadcastState();
  }

  start(config = {}) {
    if (this.humanCount() === 0 || this.tutorial) return;
    this.applyConfig(config);
    this.clearTimers();
    this.active.clear();
    for (const p of this.players.values()) {
      p.score = 0;
      p.stats = makeStats();
    }
    this.winner = null;
    this.lastMatchStats = null;
    this.matchFastest = null;
    this.totalSolves = 0;
    this.lastWinnerId = null;
    this.state = 'playing';
    this.broadcastState();
    this.refill();
  }

  scheduleBotsForChallenge(challenge) {
    const bots = [...this.players.values()].filter((p) => p.isBot);
    if (!bots.length) return;
    const set = new Set();
    this.botTimers.set(challenge.id, set);

    for (const bot of bots) {
      const delay = estimateBotSolveMs(bot, challenge, this.config.concurrent);
      const t = setTimeout(() => {
        set.delete(t);
        if (this.state !== 'playing') return;
        if (!this.active.has(challenge.id)) return;
        if (!this.players.has(bot.id)) return;
        this.submitAnswer(bot.id, challenge.id, challenge._answer);
      }, delay);
      set.add(t);
    }
  }

  spawnChallenge() {
    if (this.state !== 'playing') return;
    // Slight variety bias: try not to duplicate an already-open game type if pool has room
    const openTypes = new Set([...this.active.values()].map((c) => c.gameType));
    const freshPool = this.config.types.filter((t) => !openTypes.has(t));
    const pool = freshPool.length ? freshPool : this.config.types;
    const type = pool[Math.floor(Math.random() * pool.length)];

    const ch = makeChallenge(
      type,
      this.config.gameDifficulties[type] || this.config.difficulty,
      this.config.conversionTypes,
      this.config.difficultySettings[type]
    );
    ch.openedAt = Date.now();
    this.active.set(ch.id, ch);
    this.io.to(this.code).emit('challengeOpen', { ...Room.safe(ch), startedAt: ch.openedAt });
    this.scheduleBotsForChallenge(ch);
  }

  refill() {
    while (this.state === 'playing' && this.active.size < this.config.concurrent) {
      this.spawnChallenge();
    }
  }

  submitAnswer(playerId, challengeId, value) {
    if (this.state !== 'playing') return 'closed';
    const challenge = this.active.get(challengeId);
    if (!challenge) return 'closed';
    const player = this.players.get(playerId);
    if (!player) return 'closed';

    if (!checkAnswer(challenge, value)) {
      player.stats.wrong++;
      return 'wrong';
    }

    // First correct answer closes this window.
    const solveMs = Math.max(100, Date.now() - (challenge.openedAt || Date.now()));
    player.score++;
    player.stats.solved++;
    player.stats.totalSolveMs += solveMs;
    if (player.stats.fastestMs === null || solveMs < player.stats.fastestMs) {
      player.stats.fastestMs = solveMs;
    }

    // Update streaks: continuing player builds streak, others reset
    for (const p of this.players.values()) {
      if (p.id === playerId) {
        p.stats.streak++;
        if (p.stats.streak > p.stats.bestStreak) p.stats.bestStreak = p.stats.streak;
      } else {
        p.stats.streak = 0;
        p.stats.deficit = Math.max(p.stats.deficit, player.score - p.score);
      }
    }
    this.lastWinnerId = playerId;
    this.totalSolves++;

    if (!this.matchFastest || solveMs < this.matchFastest.ms) {
      this.matchFastest = {
        playerId,
        playerName: player.name,
        isBot: !!player.isBot,
        type: challenge.type,
        ms: solveMs,
      };
    }

    this.active.delete(challengeId);
    this.clearChallengeBotTimers(challengeId);

    this.io.to(this.code).emit('roundResult', {
      challengeId,
      type: challenge.type,
      answer: challenge._answer,
      winnerId: playerId,
      clearEffect: player.gear?.effect || null,
      winnerName: player.name,
      winnerIsBot: !!player.isBot,
      solveMs,
      streak: player.stats.streak,
    });

    // Occasional charming CPU streak banter
    if (player.isBot && player.stats.streak === 3 && Math.random() < 0.7) {
      this.addChat({ botName: player.name, text: randomQuip('streak') });
    }

    if (player.score >= this.config.targetScore) {
      this.endGame({ id: playerId, name: player.name, score: player.score, isBot: !!player.isBot });
      return 'correct';
    }

    this.broadcastState();

    const t = setTimeout(() => {
      this.timers.delete(t);
      this.refill();
    }, REFILL_DELAY_MS);
    this.timers.add(t);
    return 'correct';
  }

  buildMatchStats() {
    const standings = [...this.players.values()]
      .map((p) => {
        const attempts = p.stats.solved + p.stats.wrong;
        return {
          id: p.id,
          name: p.name,
          isBot: !!p.isBot,
          tier: p.tier || null,
          score: p.score,
          solved: p.stats.solved,
          wrong: p.stats.wrong,
          accuracy: attempts > 0 ? Math.round((p.stats.solved / attempts) * 100) : 100,
          avgMs: p.stats.solved > 0 ? Math.round(p.stats.totalSolveMs / p.stats.solved) : null,
          fastestMs: p.stats.fastestMs,
          bestStreak: p.stats.bestStreak,
        };
      })
      .sort((a, b) => b.score - a.score || (a.avgMs || 999999) - (b.avgMs || 999999));

    let bestStreakHolder = null;
    for (const s of standings) {
      if (s.bestStreak >= 2 && (!bestStreakHolder || s.bestStreak > bestStreakHolder.streak)) {
        bestStreakHolder = { name: s.name, streak: s.bestStreak };
      }
    }

    return {
      totalSolves: this.totalSolves,
      fastest: this.matchFastest,
      bestStreak: bestStreakHolder,
      standings,
    };
  }

  endGame(winner) {
    this.clearTimers();
    this.active.clear();
    this.state = 'over';
    this.winner = winner;
    this.lastMatchStats = this.buildMatchStats();

    // Bot post-match GG
    const bots = [...this.players.values()].filter((p) => p.isBot);
    if (bots.length) {
      const speaker = winner.isBot
        ? this.players.get(winner.id)
        : bots[Math.floor(Math.random() * bots.length)];
      if (speaker) {
        this.addChat({
          botName: speaker.name,
          text: randomQuip(winner.isBot ? 'win' : 'lose'),
        });
      }
    }

    this.broadcastState();
    this.io.to(this.code).emit('gameOver', { winner, stats: this.lastMatchStats });
    if (this.onGameEnded) this.onGameEnded();
  }

  stop() {
    this.clearTimers();
    this.active.clear();
    this.state = 'lobby';
    this.tutorial = null;
    this.winner = null;
    this.broadcastState();
  }
}

function clampInt(v, min, max, fallback) {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function validTypes(types) {
  if (!Array.isArray(types)) return null;
  const filtered = types.filter((t) => ALL_TYPES.includes(t));
  return filtered.length ? filtered : null;
}

function validConversionTypes(types) {
  if (!Array.isArray(types)) return null;
  const filtered = types.filter((type) => CONVERSION_TYPES.includes(type));
  return filtered.length ? filtered : null;
}

function validDifficultySettings(settings) {
  const source = settings && typeof settings === 'object' ? settings : {};
  return Object.fromEntries(
    ALL_TYPES.map((type) => [type, validOneDifficultySettings(source[type])]).filter(
      ([, value]) => Object.keys(value).length
    )
  );
}

function validOneDifficultySettings(source) {
  source = source && typeof source === 'object' ? source : {};
  const int = (key, min, max) => {
    const value = parseInt(source[key], 10);
    return Number.isNaN(value) ? undefined : Math.max(min, Math.min(max, value));
  };
  const out = {};
  for (const [key, min, max] of [
    ['words', 1, 10],
    ['maxNum', 1, 65535],
    ['bits', 1, 16],
    ['xorMax', 1, 65535],
    ['knockPorts', 1, 8],
    ['knockOffset', 0, 5000],
    ['choices', 2, 6],
    ['hashPrefix', 1, 32],
    ['cipherShiftMax', 2, 25],
    ['matrixSize', 3, 7],
    ['matrixSeq', 2, 6],
  ]) {
    const value = int(key, min, max);
    if (value !== undefined) out[key] = value;
  }
  const commits = int('commits', 2, 30);
  const prefix = int('prefix', 1, 10);
  if (commits !== undefined || prefix !== undefined) {
    out.reparent = {
      ...(commits !== undefined && { commits }),
      ...(prefix !== undefined && { prefix }),
    };
  }
  if (typeof source.cidrs === 'string') {
    const cidrs = source.cidrs
      .split(',')
      .map((value) => parseInt(value.trim(), 10))
      .filter((value) => Number.isInteger(value) && value >= 1 && value <= 30);
    if (cidrs.length) out.cidrs = [...new Set(cidrs)];
  }
  return out;
}

function validGameDifficulties(difficulties) {
  if (!difficulties || typeof difficulties !== 'object') return {};
  return Object.fromEntries(
    ALL_TYPES.filter((type) => DIFFICULTIES.includes(difficulties[type])).map((type) => [
      type,
      difficulties[type],
    ])
  );
}

const ROOM_PREFIXES = ['NODE', 'ROOT', 'ZERO', 'HACK', 'CYBR', 'PORT', 'BYTE', 'KERN', 'SOCK', 'GRID'];

class RoomManager {
  constructor(io, opts = {}) {
    this.io = io;
    this.rooms = new Map();
    this._onGameEnded = opts.onGameEnded || null;
    this._publicTimer = null;
    this._publicKey = '';
  }

  get(code) {
    return this.rooms.get(code);
  }

  getOrCreate(code) {
    let room = this.rooms.get(code);
    if (!room) {
      room = new Room(code, this.io);
      room.onGameEnded = this._onGameEnded;
      this.rooms.set(code, room);
    }
    return room;
  }

  delete(code) {
    const room = this.rooms.get(code);
    if (room) room.clearTimers();
    this.rooms.delete(code);
  }

  generateCode() {
    for (let i = 0; i < 30; i++) {
      const code = `${ROOM_PREFIXES[Math.floor(Math.random() * ROOM_PREFIXES.length)]}${Math.floor(10 + Math.random() * 89)}`;
      if (!this.rooms.has(code)) return code;
    }
    return `RM${Math.floor(1000 + Math.random() * 8999)}`;
  }

  // Pick the best open public lobby with humans waiting, or null.
  findBestPublicLobby() {
    const candidates = [...this.rooms.values()]
      .filter((r) => r.public && r.state !== 'playing' && r.humanCount() > 0)
      .sort((a, b) => b.humanCount() - a.humanCount());
    return candidates[0] || null;
  }

  // Public rooms (both waiting in lobby/over AND currently playing so players
  // can see live activity and jump in!).
  publicList() {
    return [...this.rooms.values()]
      .filter((r) => r.public && r.humanCount() > 0)
      .map((r) => {
        const host = r.players.get(r.hostId);
        const topScore = Math.max(0, ...[...r.players.values()].map((p) => p.score));
        return {
          code: r.code,
          state: r.state,
          humans: r.humanCount(),
          bots: r.botCount(),
          players: r.players.size,
          hostName: host ? host.name : 'anon',
          difficulty: r.config.difficulty,
          targetScore: r.config.targetScore,
          topScore,
          gameCount: r.config.types.length,
        };
      })
      .sort((a, b) => {
        // Waiting lobbies first, then by human count descending
        const aWait = a.state !== 'playing' ? 0 : 1;
        const bWait = b.state !== 'playing' ? 0 : 1;
        if (aWait !== bWait) return aWait - bWait;
        if (b.humans !== a.humans) return b.humans - a.humans;
        return a.code.localeCompare(b.code);
      });
  }

  _publicListKey() {
    return JSON.stringify(this.publicList());
  }

  broadcastPublic() {
    if (this._publicTimer) clearTimeout(this._publicTimer);
    this._publicTimer = setTimeout(() => {
      this._publicTimer = null;
      this._emitPublic();
    }, 80);
  }

  _emitPublic() {
    const key = this._publicListKey();
    if (key === this._publicKey) return;
    this._publicKey = key;
    this.io.emit('publicRooms', this.publicList());
  }
}

module.exports = { RoomManager, Room };
