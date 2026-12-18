import { Achievements, useSave, change } from '../Profile';
import React, { useEffect, useRef, useState } from 'react';
import { socket } from '../socket';
import { THEMES } from '../theme';
import { useIsCoarsePointer } from '../useIsMobile';

const RAND_WORDS = ['NODE', 'ZERO', 'ROOT', 'BYTE', 'HACK', 'CYBR', 'PORT', 'GRID', 'KERN'];
const QUICK_CHATS = ['Anyone up for a game?', 'Party Mix?', 'Ready to play!'];

function makeRandomCode() {
  return `${RAND_WORDS[Math.floor(Math.random() * RAND_WORDS.length)]}${Math.floor(10 + Math.random() * 89)}`;
}

export default function Join({
  onJoin,
  onQuickPlay,
  onSoloPlay,
  publicRooms = [],
  loungeMessages = [],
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
  const [loungeText, setLoungeText] = useState('');
  const [modNotice, setModNotice] = useState('');
  const [hiddenSenders, setHiddenSenders] = useState(() => new Set());
  const [reportedIds, setReportedIds] = useState(() => new Set());
  const loungeLogRef = useRef(null);
  const noticeTimerRef = useRef(null);

  useEffect(() => {
    if (initialRoom) setRoom(initialRoom);
  }, [initialRoom]);

  useEffect(() => {
    const t = setTimeout(() => {
      socket.emit('setPresence', { username: name.trim(), lfg });
    }, 250);
    return () => clearTimeout(t);
  }, [name, lfg]);

  useEffect(() => {
    if (loungeLogRef.current) {
      loungeLogRef.current.scrollTop = loungeLogRef.current.scrollHeight;
    }
  }, [loungeMessages]);

  const showNotice = (msg, ms = 4200) => {
    setModNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setModNotice(''), ms);
  };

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

  const sendLoungeText = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const h = ensureHandle();
    socket.emit('loungeChat', { username: h, text: clean }, (res) => {
      if (res && !res.ok) {
        showNotice(res.error || 'Message blocked by auto-mod.');
      } else {
        setModNotice('');
      }
    });
  };

  const sendLounge = (e) => {
    e.preventDefault();
    if (!loungeText.trim()) return;
    sendLoungeText(loungeText);
    setLoungeText('');
  };

  const reportMsg = (msg) => {
    if (reportedIds.has(msg.id)) return;
    setReportedIds((prev) => new Set(prev).add(msg.id));
    socket.emit('loungeReport', { id: msg.id }, (res) => {
      if (res && res.ok) {
        showNotice(
          res.removed
            ? 'Message removed by community auto-mod.'
            : 'Reported — message hidden for you.'
        );
        if (msg.senderId) {
          setHiddenSenders((prev) => new Set(prev).add(msg.senderId));
        }
      } else if (res && res.error) {
        showNotice(res.error);
      }
    });
  };

  const hideSender = (senderId, senderName) => {
    if (!senderId) return;
    setHiddenSenders((prev) => new Set(prev).add(senderId));
    showNotice(`Muted ${senderName} locally.`);
  };

  const visibleLounge = loungeMessages.filter((m) => !m.senderId || !hiddenSenders.has(m.senderId));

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
        <div className="hub-left">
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
                    : 'Open a new public lobby & invite online players'}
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

            {publicRooms.length === 0 ? (
              <div className="empty-rooms">
                No public lobbies right now — hit <b>Quick Play</b> to start one, or ping <b>#lounge</b>!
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

        <aside className="panel hub-lounge">
          <div className="panel-head">
            <span>// #lounge — global hub</span>
            <span className="panel-sub" title="Auto-moderated: no links, scams, slurs, or spam">
              🛡 auto-mod · {serverStats.inLounge || 1} here
            </span>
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

          <div className="chat-log lounge-log" ref={loungeLogRef}>
            {visibleLounge.length === 0 ? (
              <div className="chat-empty">
                // say hi to find teammates (auto-moderated: no links or spam)
              </div>
            ) : (
              visibleLounge.map((m) =>
                m.isInvite && m.invite ? (
                  <div key={m.id} className="lounge-invite-card">
                    <div className="lic-text">
                      <b>{m.invite.hostName}</b> {m.invite.text}
                    </div>
                    <button
                      type="button"
                      className="chip on"
                      onClick={() => handleJoinRoomCode(m.invite.code)}
                    >
                      ▸ Join {m.invite.code}
                    </button>
                  </div>
                ) : (
                  <div key={m.id} className={`chat-msg lounge-msg ${m.senderId === socket.id ? 'me' : ''}`}>
                    <span className="lounge-msg-body">
                      <span className="chat-name">{m.name}:</span>
                      <span className="chat-text">{m.text}</span>
                    </span>
                    {m.senderId && m.senderId !== socket.id ? (
                      <span className="lounge-msg-actions">
                        <button
                          type="button"
                          className="lounge-act-btn"
                          onClick={() => reportMsg(m)}
                          title="Report spam or abuse (2 reports auto-removes)"
                        >
                          ⚑
                        </button>
                        <button
                          type="button"
                          className="lounge-act-btn"
                          onClick={() => hideSender(m.senderId, m.name)}
                          title={`Mute ${m.name} locally`}
                        >
                          ×
                        </button>
                      </span>
                    ) : null}
                  </div>
                )
              )
            )}
          </div>

          <div className="quick-chat-bar">
            {QUICK_CHATS.map((phrase) => (
              <button
                key={phrase}
                type="button"
                className="quick-chat-chip"
                onClick={() => sendLoungeText(phrase)}
              >
                {phrase}
              </button>
            ))}
          </div>

          <form className="chat-form" onSubmit={sendLounge}>
            <span className="caret">&gt;</span>
            <input
              value={loungeText}
              onChange={(e) => setLoungeText(e.target.value)}
              placeholder="chat in #lounge (no links)"
              maxLength={160}
              enterKeyHint="send"
            />
            <button type="submit" className="submit-inline" aria-label="Send message">
              ↵
            </button>
          </form>

          {modNotice ? <div className="mod-notice">🛡 {modNotice}</div> : null}
        </aside>
      </div>
    </div>
  );
}
