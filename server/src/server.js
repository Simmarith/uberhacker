const path = require('path');
const express = require('express');
const compression = require('compression');
const http = require('http');
const { Server } = require('socket.io');
const { RoomManager, Room } = require('./rooms');
const {
  ALL_TYPES,
  CONVERSION_TYPES,
  DIFFICULTIES,
  CHALLENGE_META,
  GAME_PRESETS,
  makeChallenge,
  checkAnswer,
} = require('./challenges');
const { BOT_TIERS } = require('./bots');

const PORT = process.env.PORT || 3000;

const app = express();
app.use(compression());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

let gamesSinceRestart = 0;

// Connected user presence: socketId -> { name, roomCode, lfg }
const presence = new Map();

// Global #lounge chat history (on the join hub) so online players can meet up.
const loungeChat = [];
let loungeSeq = 0;

function pushLoungeMessage(msg) {
  const full = { id: ++loungeSeq, ts: Date.now(), ...msg };
  loungeChat.push(full);
  if (loungeChat.length > 45) loungeChat.shift();
  io.emit('loungeMessage', full);
  return full;
}

const manager = new RoomManager(io, {
  onGameEnded: () => {
    gamesSinceRestart++;
    broadcastStats();
  },
});

let statsTimer = null;
function getServerStats() {
  let inLounge = 0;
  let inRooms = 0;
  let inGame = 0;
  const lfgPlayers = [];
  for (const [id, info] of presence.entries()) {
    if (!info.roomCode) {
      inLounge++;
      if (info.lfg && info.name) {
        lfgPlayers.push({ id, name: info.name });
      }
    } else {
      inRooms++;
      const r = manager.get(info.roomCode);
      if (r && r.state === 'playing') inGame++;
    }
  }
  return {
    gamesSinceRestart,
    online: presence.size,
    inLounge,
    inRooms,
    inGame,
    activeRooms: manager.rooms.size,
    lfgPlayers,
  };
}

function broadcastStats() {
  if (statsTimer) clearTimeout(statsTimer);
  statsTimer = setTimeout(() => {
    statsTimer = null;
    io.emit('serverStats', getServerStats());
  }, 80);
}

// Per-socket lobby practice challenges.
const demos = new Map();

const clientDist = path.resolve(__dirname, '../../client/dist');
app.use(
  express.static(clientDist, {
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

function sanitizeName(name) {
  return String(name || '').trim().slice(0, 20) || 'anon';
}

function sanitizeCode(code) {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

function makeRateLimiter({ rate, burst }) {
  let tokens = burst;
  let last = Date.now();
  return {
    allow(cost = 1) {
      const now = Date.now();
      tokens = Math.min(burst, tokens + ((now - last) / 1000) * rate);
      last = now;
      if (tokens < cost) return false;
      tokens -= cost;
      return true;
    },
  };
}

const CATALOG_PAYLOAD = {
  types: ALL_TYPES,
  conversionTypes: CONVERSION_TYPES,
  difficulties: DIFFICULTIES,
  meta: CHALLENGE_META,
  presets: GAME_PRESETS,
  botTiers: BOT_TIERS,
};

io.on('connection', (socket) => {
  let roomCode = null;
  let lastInviteBroadcast = 0;

  presence.set(socket.id, { name: null, roomCode: null, lfg: false });

  const limiter = makeRateLimiter({ rate: 25, burst: 50 });

  // Seed initial hub data right away
  socket.emit('catalog', CATALOG_PAYLOAD);
  socket.emit('publicRooms', manager.publicList());
  socket.emit('loungeHistory', loungeChat);
  socket.emit('serverStats', getServerStats());
  broadcastStats();

  const leaveCurrentRoom = () => {
    if (!roomCode) return;
    const code = roomCode;
    roomCode = null;
    socket.leave(code);
    const info = presence.get(socket.id);
    if (info) info.roomCode = null;

    const r = manager.get(code);
    if (!r) return;
    const leaver = r.players.get(socket.id);
    r.removePlayer(socket.id);
    if (r.isEmpty()) {
      manager.delete(code);
    } else {
      if (leaver) r.addChat({ system: true, text: `${leaver.name} left` });
      r.broadcastState();
    }
    manager.broadcastPublic();
    broadcastStats();
  };

  const joinRoom = ({ code, name, makePublic, addDefaultBots }, ack) => {
    if (!code) return ack && ack({ ok: false, error: 'Invalid room code.' });
    if (roomCode && roomCode !== code) leaveCurrentRoom();

    const existed = !!manager.get(code);
    const r = manager.getOrCreate(code);
    if (r.players.has(socket.id)) {
      return ack && ack({ ok: true, you: socket.id, ...CATALOG_PAYLOAD });
    }

    r.addPlayer(socket.id, name);
    if (!existed && makePublic) r.public = true;
    if (!existed && addDefaultBots) {
      r.addBot('easy');
      r.addBot('normal');
    }

    socket.join(code);
    roomCode = code;

    const info = presence.get(socket.id);
    if (info) {
      info.name = name;
      info.roomCode = code;
      info.lfg = false;
    }

    if (ack) ack({ ok: true, you: socket.id, room: code, ...CATALOG_PAYLOAD });
    r.broadcastState();
    manager.broadcastPublic();
    broadcastStats();

    socket.emit('chatHistory', r.chat);
    r.addChat({ system: true, text: `${name} joined` });

    if (r.state === 'playing') {
      for (const c of r.openChallenges()) {
        socket.emit('challengeOpen', { ...c, startedAt: c.openedAt || Date.now() });
      }
    }
  };

  socket.on('setPresence', ({ username, lfg } = {}) => {
    const info = presence.get(socket.id);
    if (!info) return;
    if (username !== undefined) {
      const clean = String(username || '').trim().slice(0, 20);
      info.name = clean || null;
    }
    if (typeof lfg === 'boolean') info.lfg = lfg;
    broadcastStats();
  });

  socket.on('loungeChat', ({ username, text } = {}) => {
    if (!limiter.allow(6)) return;
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!clean) return;
    const info = presence.get(socket.id);
    const name = sanitizeName(username || (info && info.name));
    if (info) info.name = name;
    pushLoungeMessage({
      senderId: socket.id,
      name,
      text: clean,
    });
  });

  socket.on('join', ({ room, username }, ack) => {
    joinRoom({ code: sanitizeCode(room), name: sanitizeName(username) }, ack);
  });

  // One-click Quick Play: join the best open public lobby with humans, or spin
  // up a fresh public lobby and announce it in #lounge!
  socket.on('quickPlay', ({ username } = {}, ack) => {
    const name = sanitizeName(username);
    const existing = manager.findBestPublicLobby();
    if (existing) {
      return joinRoom({ code: existing.code, name }, ack);
    }
    const code = manager.generateCode();
    joinRoom({ code, name, makePublic: true }, ack);
    pushLoungeMessage({
      system: false,
      isInvite: true,
      name,
      invite: {
        code,
        hostName: name,
        difficulty: 'normal',
        text: 'opened a public match — jump in!',
      },
    });
  });

  // One-click Solo vs CPUs: private room pre-loaded with 2 CPU opponents.
  socket.on('soloPlay', ({ username } = {}, ack) => {
    const name = sanitizeName(username);
    const code = manager.generateCode();
    joinRoom({ code, name, makePublic: false, addDefaultBots: true }, ack);
  });

  // Host in a lobby can ping #lounge with a clickable room invite card.
  socket.on('broadcastInvite', (ack) => {
    const r = roomCode && manager.get(roomCode);
    if (!r || socket.id !== r.hostId) {
      return ack && ack({ ok: false, error: 'Only host can invite.' });
    }
    const now = Date.now();
    if (now - lastInviteBroadcast < 15000) {
      return ack && ack({ ok: false, error: 'Wait a few seconds before pinging again.' });
    }
    lastInviteBroadcast = now;
    if (!r.public) {
      r.public = true;
      r.broadcastState();
      manager.broadcastPublic();
    }
    const host = r.players.get(r.hostId);
    pushLoungeMessage({
      isInvite: true,
      name: host ? host.name : 'host',
      invite: {
        code: r.code,
        hostName: host ? host.name : 'host',
        difficulty: r.config.difficulty,
        humans: r.humanCount(),
        bots: r.botCount(),
        text: `is looking for players (${r.config.difficulty}, first to ${r.config.targetScore})`,
      },
    });
    if (ack) ack({ ok: true });
  });

  socket.on('leave', () => {
    leaveCurrentRoom();
  });

  socket.on('chat', ({ text } = {}) => {
    if (!limiter.allow(5)) return;
    const r = roomCode && manager.get(roomCode);
    if (r) r.addChat({ socketId: socket.id, text });
  });

  socket.on('updateConfig', (config) => {
    if (!limiter.allow(2)) return;
    const r = roomCode && manager.get(roomCode);
    if (r && socket.id === r.hostId) {
      r.updateConfig(config || {});
      manager.broadcastPublic();
    }
  });

  socket.on('addBot', ({ tier } = {}) => {
    const r = roomCode && manager.get(roomCode);
    if (r && socket.id === r.hostId && r.state !== 'playing') {
      r.addBot(tier || 'normal');
      manager.broadcastPublic();
    }
  });

  socket.on('removeBot', ({ botId } = {}) => {
    const r = roomCode && manager.get(roomCode);
    if (r && socket.id === r.hostId && r.state !== 'playing') {
      r.removeBot(botId);
      manager.broadcastPublic();
    }
  });

  socket.on('setBotTier', ({ botId, tier } = {}) => {
    const r = roomCode && manager.get(roomCode);
    if (r && socket.id === r.hostId && r.state !== 'playing') {
      r.setBotTier(botId, tier);
    }
  });

  socket.on('start', (config) => {
    const r = roomCode && manager.get(roomCode);
    if (r && socket.id === r.hostId) {
      r.start(config || {});
      manager.broadcastPublic();
      broadcastStats();
    }
  });

  socket.on('setPublic', ({ public: isPublic } = {}) => {
    const r = roomCode && manager.get(roomCode);
    if (!r || socket.id !== r.hostId) return;
    r.public = !!isPublic;
    r.broadcastState();
    manager.broadcastPublic();
  });

  socket.on('answer', ({ challengeId, value }, ack) => {
    if (!limiter.allow()) return ack && ack({ result: 'throttled' });
    const r = roomCode && manager.get(roomCode);
    if (!r) return ack && ack({ result: 'closed' });
    const result = r.submitAnswer(socket.id, challengeId, value);
    if (ack) ack({ result });
    if (result === 'correct') manager.broadcastPublic();
  });

  socket.on('demo', ({ type, difficulty } = {}, ack) => {
    if (!limiter.allow(2)) return ack && ack({ ok: false, error: 'slow down.' });
    const ch = makeChallenge(type, difficulty);
    demos.set(socket.id, ch);
    if (ack) ack({ ok: true, challenge: Room.safe(ch) });
  });

  socket.on('demoAnswer', ({ value } = {}, ack) => {
    if (!limiter.allow(2)) return ack && ack({ result: 'throttled' });
    const ch = demos.get(socket.id);
    if (!ch) return ack && ack({ result: 'closed' });
    if (ack) ack({ result: checkAnswer(ch, value) ? 'correct' : 'wrong' });
  });

  socket.on('stop', () => {
    const r = roomCode && manager.get(roomCode);
    if (r && socket.id === r.hostId) {
      r.stop();
      manager.broadcastPublic();
      broadcastStats();
    }
  });

  socket.on('disconnect', () => {
    demos.delete(socket.id);
    presence.delete(socket.id);
    leaveCurrentRoom();
    broadcastStats();
  });
});

app.get(/.*/, (req, res) => {
  res.sendFile(path.join(clientDist, 'index.html'), (err) => {
    if (err) res.status(404).send('Client not built. Run `npm run build`.');
  });
});

server.listen(PORT, () => {
  console.log(`uberhacker server on http://localhost:${PORT}`);
});
