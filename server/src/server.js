const { attach } = require('./profile');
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
const { AutoModerator, extractIp } = require('./moderation');

const PORT = process.env.PORT || 3000;

const app = express();
app.use(compression());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const mod = new AutoModerator();

let gamesSinceRestart = 0;

// Connected user presence: socketId -> { name, roomCode, lfg, ip }
const presence = new Map();

// Global #lounge chat history (on the join hub) so online players can meet up.
const loungeChat = [];
let loungeSeq = 0;

function pushLoungeMessage(msg, senderIp = null) {
  const full = { id: ++loungeSeq, ts: Date.now(), ...msg };
  loungeChat.push(full);
  if (loungeChat.length > 45) loungeChat.shift();
  if (senderIp && !msg.system) {
    mod.trackLoungeMessage(full.id, senderIp);
  }
  io.emit('loungeMessage', full);
  return full;
}

function removeLoungeMessage(msgId) {
  const idx = loungeChat.findIndex((m) => m.id === msgId);
  if (idx !== -1) loungeChat.splice(idx, 1);
  io.emit('loungeDelete', { id: msgId });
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
      if (info.lfg && info.name && !mod.checkMuted(info.ip).muted) {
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
  return mod.moderateHandle(name).name;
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
  const ip = extractIp(socket);
  const connectedAt = Date.now();

  presence.set(socket.id, { name: null, roomCode: null, lfg: false, ip });

  const limiter = makeRateLimiter({ rate: 25, burst: 50 });
  const save = attach(socket, () => roomCode ? manager.get(roomCode) : null, limiter);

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
    r.players.get(socket.id).gear = save.gear;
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
      const trimmed = String(username || '').trim();
      if (!trimmed) {
        info.name = null;
      } else {
        const res = mod.moderateHandle(trimmed);
        info.name = res.ok ? res.name : null;
      }
    }
    if (typeof lfg === 'boolean') info.lfg = lfg;
    broadcastStats();
  });

  socket.on('loungeChat', ({ username, text } = {}, ack) => {
    if (!limiter.allow(6)) {
      return ack && ack({ ok: false, error: 'Slow down.' });
    }
    const check = mod.checkLoungeMessage(ip, text, connectedAt);
    if (!check.ok) {
      return ack && ack({ ok: false, error: check.error, mutedForSec: check.mutedForSec });
    }
    const info = presence.get(socket.id);
    const handleRes = mod.moderateHandle(username || (info && info.name));
    const name = handleRes.name;
    if (info) info.name = name;

    pushLoungeMessage(
      {
        senderId: socket.id,
        name,
        text: check.text,
      },
      ip
    );
    save.chat('lounge');
    if (ack) ack({ ok: true });
  });

  // Community report for #lounge messages: quorum of distinct IPs auto-removes
  // the message for everyone and mutes the offender.
  socket.on('loungeReport', ({ id } = {}, ack) => {
    if (!limiter.allow(4)) return ack && ack({ ok: false, error: 'Slow down.' });
    const msgId = parseInt(id, 10);
    if (!Number.isInteger(msgId)) return ack && ack({ ok: false, error: 'Invalid message.' });
    const res = mod.reportLoungeMessage(msgId, ip);
    if (res.ok && res.removed) {
      removeLoungeMessage(msgId);
    }
    if (ack) ack(res);
  });

  socket.on('join', ({ room, username }, ack) => {
    joinRoom({ code: sanitizeCode(room), name: sanitizeName(username) }, ack);
  });

  socket.on('quickPlay', ({ username } = {}, ack) => {
    const name = sanitizeName(username);
    const existing = manager.findBestPublicLobby();
    if (existing) {
      return joinRoom({ code: existing.code, name }, ack);
    }
    const code = manager.generateCode();
    joinRoom({ code, name, makePublic: true }, ack);
    // Only auto-announce to #lounge if this IP passes invite rate/mute checks
    if (mod.checkInviteBroadcast(ip).ok) {
      pushLoungeMessage(
        {
          system: false,
          isInvite: true,
          senderId: socket.id,
          name,
          invite: {
            code,
            hostName: name,
            difficulty: 'normal',
            text: 'opened a public match — jump in!',
          },
        },
        ip
      );
    }
  });

  socket.on('soloPlay', ({ username } = {}, ack) => {
    const name = sanitizeName(username);
    const code = manager.generateCode();
    joinRoom({ code, name, makePublic: false, addDefaultBots: true }, ack);
  });

  socket.on('broadcastInvite', (ack) => {
    const r = roomCode && manager.get(roomCode);
    if (!r || socket.id !== r.hostId) {
      return ack && ack({ ok: false, error: 'Only host can invite.' });
    }
    const check = mod.checkInviteBroadcast(ip);
    if (!check.ok) {
      return ack && ack({ ok: false, error: check.error });
    }
    if (!r.public) {
      r.public = true;
      r.broadcastState();
      manager.broadcastPublic();
    }
    const host = r.players.get(r.hostId);
    pushLoungeMessage(
      {
        isInvite: true,
        senderId: socket.id,
        name: host ? host.name : 'host',
        invite: {
          code: r.code,
          hostName: host ? host.name : 'host',
          difficulty: r.config.difficulty,
          humans: r.humanCount(),
          bots: r.botCount(),
          text: `is looking for players (${r.config.difficulty}, first to ${r.config.targetScore})`,
        },
      },
      ip
    );
    if (ack) ack({ ok: true });
  });

  socket.on('leave', () => {
    leaveCurrentRoom();
  });

  socket.on('chat', ({ text } = {}) => {
    if (!limiter.allow(5)) return;
    const r = roomCode && manager.get(roomCode);
    if (!r) return;
    const check = mod.checkRoomMessage(text);
    if (!check.ok) return;
    r.addChat({ socketId: socket.id, text: check.text });
    const goodGame = r.state === 'over' && r.lastMatchStats.standings.some(p => p.id === socket.id)
      && /\b(?:gg|ggwp|good game)\b/i.test(check.text);
    save.chat('room', goodGame);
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
    const challenge = r.active.get(challengeId);
    const result = r.submitAnswer(socket.id, challengeId, value);
    if (result === 'correct') save.clear(r.players.get(socket.id).stats, r.winner?.id === socket.id, challenge, r);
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
    const correct = checkAnswer(ch, value);
    if (correct) {
      demos.delete(socket.id);
      save.practice();
    }
    if (ack) ack({ result: correct ? 'correct' : 'wrong' });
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
  console.log(`uberhacker server on http://localhost:${server.address().port}`);
});
