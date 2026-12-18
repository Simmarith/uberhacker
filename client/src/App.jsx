import { useSave, change } from './Profile';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { socket } from './socket';
import Join from './components/Join.jsx';
import Lobby from './components/Lobby.jsx';
import Desktop from './components/Desktop.jsx';
import {
  isMuted,
  setMuted as setSoundMuted,
  playSpawn,
  playWin,
  playOtherWin,
  playGameStart,
  playVictory,
} from './sound';
import { THEMES, applyTheme } from './theme';

const CLOSE_AFTER_MS = 1300;

function readRoomFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    return code;
  } catch {
    return '';
  }
}

// Compute a smart, minimally-overlapping window position using candidate slots
// that avoid existing windows, the top-left breach feed, and the bottom taskbar.
function pickWindowPos(existingWindows) {
  const WIN_W = Math.min(420, window.innerWidth - 24);
  const WIN_H = 310;
  const TASKBAR = 56;
  const PAD = 16;
  const maxX = Math.max(PAD, window.innerWidth - WIN_W - PAD);
  const maxY = Math.max(PAD, window.innerHeight - WIN_H - TASKBAR);

  let best = { x: PAD, y: PAD };
  let bestScore = -Infinity;

  for (let i = 0; i < 18; i++) {
    const x = Math.round(PAD + Math.random() * Math.max(0, maxX - PAD));
    const y = Math.round(PAD + Math.random() * Math.max(0, maxY - PAD));
    let minDist = Infinity;
    for (const w of existingWindows) {
      const dx = (w.pos?.x || 0) - x;
      const dy = (w.pos?.y || 0) - y;
      const d = Math.hypot(dx, dy);
      if (d < minDist) minDist = d;
    }
    if (existingWindows.length === 0) {
      // First window spawns near comfortable center-left
      return {
        x: Math.round(Math.max(PAD, Math.min(maxX, window.innerWidth * 0.28 + (Math.random() - 0.5) * 100))),
        y: Math.round(Math.max(PAD, Math.min(maxY, window.innerHeight * 0.16 + (Math.random() - 0.5) * 60))),
      };
    }
    if (minDist > bestScore) {
      bestScore = minDist;
      best = { x, y };
    }
  }
  return best;
}

export default function App() {
  const [joined, setJoined] = useState(false);
  const [you, setYou] = useState(null);
  const [types, setTypes] = useState([]);
  const [conversionTypes, setConversionTypes] = useState([]);
  const [difficulties, setDifficulties] = useState(['easy', 'normal', 'hard']);
  const [meta, setMeta] = useState({});
  const [presets, setPresets] = useState([]);
  const [room, setRoom] = useState(null);
  const [windows, setWindows] = useState([]);
  const [messages, setMessages] = useState([]);
  const [publicRooms, setPublicRooms] = useState([]);
  const [loungeMessages, setLoungeMessages] = useState([]);
  const [serverStats, setServerStats] = useState({ gamesSinceRestart: 0, online: 1 });
  const [breachFeed, setBreachFeed] = useState([]);
  const [pulseKey, setPulseKey] = useState(0);
  const [initialRoom] = useState(() => readRoomFromUrl());
  const [muted, setMutedState] = useState(() => isMuted());
  const [theme, setThemeState] = useState(() => applyTheme('matrix'));

  const profile = useSave()?.profile;
  useEffect(() => {
    if (!profile) return;
    setMutedState(setSoundMuted(profile.muted));
    setThemeState(applyTheme(profile.theme));
  }, [profile?.theme, profile?.muted]);

  const zRef = useRef(10);
  const feedSeqRef = useRef(0);
  const prevStateRef = useRef(null);
  const arrangeSeqRef = useRef(0);

  const toggleMute = useCallback(() => {
    change({ muted: setSoundMuted(!isMuted()) });
  }, []);

  const selectTheme = useCallback((id) => {
    change({ theme: id });
  }, []);

  const cycleTheme = useCallback(() => {
    setThemeState((curr) => {
      const idx = THEMES.findIndex((t) => t.id === curr);
      const next = THEMES[(idx + 1) % THEMES.length].id;
      change({ theme: next });
      return applyTheme(next);
    });
  }, []);

  const focusWindow = useCallback((id) => {
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, z: ++zRef.current } : w)));
  }, []);

  const tileWindows = useCallback(() => {
    const arranged = ++arrangeSeqRef.current;
    setWindows((ws) => {
      const n = ws.length;
      if (!n) return ws;
      const cols = Math.min(n, Math.max(1, Math.floor((window.innerWidth - 32) / 430)));
      const rows = Math.ceil(n / cols);
      const cellW = (window.innerWidth - 32) / cols;
      const cellH = (window.innerHeight - 96) / Math.max(1, rows);
      return ws.map((w, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        return {
          ...w,
          pos: {
            x: Math.round(16 + c * cellW + Math.max(0, (cellW - 420) / 2)),
            y: Math.round(28 + r * cellH),
            arranged,
          },
        };
      });
    });
  }, []);

  const applyCatalog = useCallback((data) => {
    if (!data) return;
    if (data.types) setTypes(data.types);
    if (data.conversionTypes) setConversionTypes(data.conversionTypes);
    if (data.difficulties) setDifficulties(data.difficulties);
    if (data.meta) setMeta(data.meta);
    if (data.presets) setPresets(data.presets);
  }, []);

  useEffect(() => {
    const onCatalog = (data) => applyCatalog(data);

    const onRoomState = (state) => {
      const prev = prevStateRef.current;
      prevStateRef.current = state.state;
      setRoom(state);
      if (state.state === 'playing' && prev !== 'playing') {
        playGameStart();
        setBreachFeed([]);
      }
      if (state.state !== 'playing') {
        setWindows([]);
      }
    };

    const onChallengeOpen = (c) => {
      playSpawn();
      setWindows((ws) => {
        if (ws.some((w) => w.id === c.id)) return ws;
        return [...ws, { id: c.id, challenge: c, pos: pickWindowPos(ws), z: ++zRef.current, solved: null }];
      });
    };

    const onRoundResult = (r) => {
      const youWon = r.winnerId === socket.id;
      if (youWon) playWin(r.streak || 1);
      else playOtherWin();
      setPulseKey((k) => k + 1);

      const feedId = ++feedSeqRef.current;
      setBreachFeed((prev) => [
        ...prev.slice(-3),
        {
          id: feedId,
          winnerName: r.winnerName,
          isBot: !!r.winnerIsBot,
          type: r.type,
          solveMs: r.solveMs || 0,
          streak: r.streak || 1,
          youWon,
        },
      ]);
      setTimeout(() => {
        setBreachFeed((prev) => prev.filter((item) => item.id !== feedId));
      }, 4500);

      setWindows((ws) =>
        ws.map((w) =>
          w.id === r.challengeId
            ? {
                ...w,
                solved: {
                  winnerName: r.winnerName,
                  youWon,
                  answer: r.answer,
                  solveMs: r.solveMs,
                  streak: r.streak,
                },
              }
            : w
        )
      );
      setTimeout(() => {
        setWindows((ws) => ws.filter((w) => w.id !== r.challengeId));
      }, CLOSE_AFTER_MS);
    };

    const onGameOver = (payload) => {
      const winner = payload && payload.winner ? payload.winner : payload;
      playVictory(winner && winner.id === socket.id);
      setWindows([]);
    };

    const onChatHistory = (log) => setMessages(Array.isArray(log) ? log : []);
    const onChatMessage = (m) =>
      setMessages((ms) => (ms.some((x) => x.id === m.id) ? ms : [...ms, m]));
    const onPublicRooms = (list) => setPublicRooms(Array.isArray(list) ? list : []);
    const onLoungeHistory = (log) => setLoungeMessages(Array.isArray(log) ? log : []);
    const onLoungeMessage = (m) =>
      setLoungeMessages((ms) => (ms.some((x) => x.id === m.id) ? ms : [...ms.slice(-44), m]));
    const onLoungeDelete = ({ id } = {}) =>
      setLoungeMessages((ms) => ms.filter((x) => x.id !== id));
    const onServerStats = (stats) => {
      if (stats && typeof stats === 'object') setServerStats(stats);
    };

    socket.on('catalog', onCatalog);
    socket.on('roomState', onRoomState);
    socket.on('challengeOpen', onChallengeOpen);
    socket.on('roundResult', onRoundResult);
    socket.on('gameOver', onGameOver);
    socket.on('chatHistory', onChatHistory);
    socket.on('chatMessage', onChatMessage);
    socket.on('publicRooms', onPublicRooms);
    socket.on('loungeHistory', onLoungeHistory);
    socket.on('loungeMessage', onLoungeMessage);
    socket.on('loungeDelete', onLoungeDelete);
    socket.on('serverStats', onServerStats);

    return () => {
      socket.off('catalog', onCatalog);
      socket.off('roomState', onRoomState);
      socket.off('challengeOpen', onChallengeOpen);
      socket.off('roundResult', onRoundResult);
      socket.off('gameOver', onGameOver);
      socket.off('chatHistory', onChatHistory);
      socket.off('chatMessage', onChatMessage);
      socket.off('publicRooms', onPublicRooms);
      socket.off('loungeHistory', onLoungeHistory);
      socket.off('loungeMessage', onLoungeMessage);
      socket.off('loungeDelete', onLoungeDelete);
      socket.off('serverStats', onServerStats);
    };
  }, [applyCatalog]);

  const sendChat = useCallback((text) => {
    socket.emit('chat', { text });
  }, []);

  const handleJoinAck = useCallback(
    (res) => {
      if (res && res.ok) {
        setJoined(true);
        setYou(res.you);
        applyCatalog(res);
        // Clean ?room= param from URL once joined
        if (window.location.search) {
          window.history.replaceState({}, '', window.location.pathname);
        }
      } else {
        alert((res && res.error) || 'Could not join.');
      }
    },
    [applyCatalog]
  );

  const join = useCallback(
    (roomCode, username) => {
      socket.emit('join', { room: roomCode, username }, handleJoinAck);
    },
    [handleJoinAck]
  );

  const quickPlay = useCallback(
    (username) => {
      socket.emit('quickPlay', { username }, handleJoinAck);
    },
    [handleJoinAck]
  );

  const soloPlay = useCallback(
    (username) => {
      socket.emit('soloPlay', { username }, handleJoinAck);
    },
    [handleJoinAck]
  );

  const leaveRoom = useCallback(() => {
    socket.emit('leave');
    setJoined(false);
    setRoom(null);
    setWindows([]);
    setMessages([]);
    setBreachFeed([]);
    prevStateRef.current = null;
  }, []);

  if (!joined || !room) {
    return (
      <Join
        onJoin={join}
        onQuickPlay={quickPlay}
        onSoloPlay={soloPlay}
        publicRooms={publicRooms}
        loungeMessages={loungeMessages}
        serverStats={serverStats}
        initialRoom={initialRoom}
        muted={muted}
        onToggleMute={toggleMute}
        theme={theme}
        onSelectTheme={selectTheme}
      />
    );
  }

  const isHost = room.hostId === you;

  if (room.state === 'playing') {
    return (
      <Desktop
        room={room}
        you={you}
        isHost={isHost}
        windows={windows}
        onFocus={focusWindow}
        onTile={tileWindows}
        messages={messages}
        onChat={sendChat}
        breachFeed={breachFeed}
        pulseKey={pulseKey}
        muted={muted}
        onToggleMute={toggleMute}
        theme={theme}
        onCycleTheme={cycleTheme}
      />
    );
  }

  return (
    <Lobby
      room={room}
      you={you}
      isHost={isHost}
      types={types}
      conversionTypes={conversionTypes}
      difficulties={difficulties}
      meta={meta}
      presets={presets}
      messages={messages}
      onChat={sendChat}
      onLeave={leaveRoom}
      serverStats={serverStats}
      muted={muted}
      onToggleMute={toggleMute}
      theme={theme}
      onSelectTheme={selectTheme}
    />
  );
}
