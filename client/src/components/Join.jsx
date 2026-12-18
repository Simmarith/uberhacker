import { Achievements, useSave, change } from '../Profile';
import React, { useEffect, useState } from 'react';
import { socket } from '../socket';
import { THEMES } from '../theme';
import { useIsCoarsePointer } from '../useIsMobile';

const RAND_WORDS = ['NODE', 'ZERO', 'ROOT', 'BYTE', 'HACK', 'CYBR', 'PORT', 'GRID', 'KERN'];

function makeRandomCode() {
  return `${RAND_WORDS[Math.floor(Math.random() * RAND_WORDS.length)]}${Math.floor(10 + Math.random() * 89)}`;
}

export default function Join({
  onJoin,
  onQuickPlay,
  onSoloPlay,
  publicRooms = [],
  serverStats = {},
  initialRoom = '',
  muted,
  onToggleMute,
  theme,
  onSelectTheme,
}) {
  const isTouch = useIsCoarsePointer();
  const save = useSave();
  const [name, updateName] = useState('');
  useEffect(() => {
    if (save) updateName(save.profile.handle);
  }, [save?.imports]);
  function setName(handle) {
    updateName(handle);
    change({ handle });
  }
  const [room, setRoom] = useState(initialRoom);
  const [lfg, setLfg] = useState(false);

  useEffect(() => {
    if (initialRoom) setRoom(initialRoom);
  }, [initialRoom]);

  useEffect(() => {
    const t = setTimeout(() => {
      socket.emit('setPresence', { username: name.trim(), lfg });
    }, 250);
    return () => clearTimeout(t);
  }, [name, lfg]);

  const ensureHandle = () => {
    const clean = name.trim();
    if (clean) return clean;
    const generated = `h4ck3r_${Math.floor(10 + Math.random() * 89)}`;
    setName(generated);
    return generated;
  };

  const submitCustom = (e) => {
    e.preventDefault();
    const h = ensureHandle();
    const code = room.trim() || makeRandomCode();
    onJoin(code, h);
  };

  const handleJoinRoomCode = (code) => {
    const h = ensureHandle();
    onJoin(code, h);
  };

  const online = serverStats.online || 1;
  const activeRooms = serverStats.activeRooms || 0;
  const gamesPlayed = serverStats.gamesSinceRestart || 0;
  const lfgPlayers = serverStats.lfgPlayers || [];

  return (
    <div className="screen hub-screen">
      <header className="hub-topbar">
        <div className="hub-status-pills">
          <span className="status-pill live">
            <span className="pulse-dot" />
            {online} online
          </span>
          <span className="status-pill">
            {activeRooms} active {activeRooms === 1 ? 'room' : 'rooms'}
          </span>
          <span className="status-pill">{gamesPlayed.toLocaleString()} matches played</span>
        </div>

        <div className="hub-utils">
          <Achievements home/>
          <div className="theme-swatches" title="CRT phosphor theme">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`swatch-btn ${theme === t.id ? 'on' : ''}`}
                style={{ '--swatch': t.swatch }}
                onClick={() => onSelectTheme(t.id)}
                title={t.label}
                aria-label={`${t.label} theme`}
              />
            ))}
          </div>
          <button
            type="button"
            className="chip on util-btn"
            onClick={onToggleMute}
            title={muted ? 'Unmute SFX' : 'Mute SFX'}
          >
            {muted ? '🔇 muted' : '🔊 sfx'}
          </button>
        </div>
      </header>

      <div className="hub-hero">
        <div className="logo glitch" data-text="uberhacker">
          uberhacker
        </div>
        <p className="tagline">// look like the hackers on TV. race friends or CPUs through cyberdeck terminals.</p>
      </div>

      {initialRoom ? (
        <div className="invite-banner">
          <span>
            ⚡ Invited to gameroom <b>{initialRoom}</b> — enter your handle and connect!
          </span>
        </div>
      ) : null}

      <div className="hub-grid">
        <section className="panel hub-connect">
          <div className="handle-row">
            <label className="handle-field">
              <span>your handle</span>
              <input
                autoFocus={!isTouch}
                value={name}
                maxLength={20}
                placeholder="n30_ph34k"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={`chip lfg-btn ${lfg ? 'on' : ''}`}
              onClick={() => {
                ensureHandle();
                setLfg((v) => !v);
              }}
              title="Show up as Looking For Game to other players online"
            >
              {lfg ? '● LFG active' : '○ set LFG'}
            </button>
          </div>
          <div className="quick-actions">
            <button
              type="button"
              className="action-card primary"
              onClick={() => onQuickPlay(ensureHandle())}
            >
              <span className="action-title">&gt; Quick Play</span>
              <span className="action-sub">
                {publicRooms.some((r) => r.state !== 'playing')
                  ? 'Join an open public lobby now'
                  : 'Start a public lobby anyone can join'}
              </span>
            </button>
            <button
              type="button"
              className="action-card"
              onClick={() => onSoloPlay(ensureHandle())}
            >
              <span className="action-title">&gt; Solo vs CPUs</span>
              <span className="action-sub">Instant private match with 2 bots ready</span>
            </button>
          </div>
          <form className="custom-room-form" onSubmit={submitCustom}>
            <span className="caret">//</span>
            <input
              value={room}
              maxLength={8}
              placeholder="ROOM CODE (e.g. NODE42)"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setRoom(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            />
            <button
              type="button"
              className="chip on"
              onClick={() => setRoom(makeRandomCode())}
              title="Generate random room code"
            >
              🎲
            </button>
            <button type="submit" className="join-btn">
              {room.trim() ? 'join / host' : 'create room'}
            </button>
          </form>
        </section>
        <section className="panel hub-rooms">
          <div className="panel-head">
            <span>// live public lobbies</span>
            <span className="panel-sub">{publicRooms.length} open</span>
          </div>
          {lfgPlayers.length > 0 ? (
            <div className="lfg-strip">
              <span className="lfg-label">LFG:</span>
              {lfgPlayers.map((p) => (
                <span key={p.id} className="lfg-pill">
                  ● {p.name}
                </span>
              ))}
            </div>
          ) : null}

          {publicRooms.length === 0 ? (
            <div className="empty-rooms">
              No public lobbies right now — hit <b>Quick Play</b> to start one!
            </div>
          ) : (
            <div className="room-list">
              {publicRooms.map((r) => (
                <div key={r.code} className="room-card">
                  <div className="room-card-main">
                    <div className="room-card-top">
                      <span className="room-card-code">{r.code}</span>
                      <span className={`room-state-badge ${r.state === 'playing' ? 'live' : 'wait'}`}>
                        {r.state === 'playing' ? `LIVE · ${r.topScore}/${r.targetScore}` : 'WAITING'}
                      </span>
                      <span className={`wdiff diff-${r.difficulty}`}>{r.difficulty}</span>
                    </div>
                    <div className="room-card-meta">
                      <span>host: {r.hostName}</span>
                      <span>·</span>
                      <span>
                        {r.humans} {r.humans === 1 ? 'player' : 'players'}
                        {r.bots > 0 ? ` + ${r.bots} CPU` : ''}
                      </span>
                      <span>·</span>
                      <span>{r.gameCount} games</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="chip on"
                    onClick={() => handleJoinRoomCode(r.code)}
                  >
                    {r.state === 'playing' ? 'jump in' : 'join'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
