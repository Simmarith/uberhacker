import React, { useEffect, useRef, useState } from 'react';
import { socket } from '../socket';
import Window from './Window.jsx';
import Calculator from './Calculator.jsx';
import Chat from './Chat.jsx';
import DesktopBg from './DesktopBg.jsx';
import { typeLabel } from './Scoreboard.jsx';
import { config } from '../config';
import { useIsMobile } from '../useIsMobile';

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="clock">{now.toTimeString().slice(0, 8)}</span>;
}

export default function Desktop({
  room,
  you,
  isHost,
  windows,
  onFocus,
  onTile,
  messages,
  onChat,
  breachFeed = [],
  pulseKey = 0,
  muted,
  onToggleMute,
  theme,
  onCycleTheme,
}) {
  const target = room.config?.targetScore || 5;
  const isMobile = useIsMobile();
  const [calcOpen, setCalcOpen] = useState(config.calculatorOpenByDefault);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [activeWinId, setActiveWinId] = useState(null);
  const lastSeenChatRef = useRef(messages.length);

  // Keep an active challenge selected on mobile whenever windows spawn/close
  useEffect(() => {
    if (!windows.length) {
      setActiveWinId(null);
      return;
    }
    setActiveWinId((curr) => {
      if (curr && windows.some((w) => w.id === curr)) return curr;
      const firstOpen = windows.find((w) => !w.solved);
      return (firstOpen || windows[0]).id;
    });
  }, [windows]);

  // Track unread room chat messages for the mobile dock badge
  useEffect(() => {
    if (isMobile && !chatOpen) {
      const added = messages.length - lastSeenChatRef.current;
      if (added > 0) setUnreadChat((u) => u + added);
    } else {
      setUnreadChat(0);
    }
    lastSeenChatRef.current = messages.length;
  }, [messages, chatOpen, isMobile]);

  const matchPointLeader = room.players.find((p) => p.score === target - 1 && target > 1);

  const scorePills = room.players.map((p) => {
    const pct = Math.min(100, Math.round((p.score / target) * 100));
    const isMatchPoint = p.score === target - 1 && target > 1;
    return (
      <span
        key={p.id}
        className={`tb-player ${p.id === you ? 'me' : ''} ${isMatchPoint ? 'matchpoint' : ''}`}
      >
        <span className="tb-fill" style={{ width: `${pct}%` }} />
        <span className="tb-player-inner">
          {p.isHost ? '★' : ''}
          {p.isBot ? <em className="tb-cpu">CPU</em> : null}
          {p.name}
          <b>{p.score}</b>
          <i>/{target}</i>
          {p.streak >= 2 ? <span className="tb-streak">🔥{p.streak}</span> : null}
        </span>
      </span>
    );
  });

  if (isMobile) {
    const activeIdx = Math.max(
      0,
      windows.findIndex((w) => w.id === activeWinId)
    );
    const activeWin = windows[activeIdx] || null;
    const latestBreach = breachFeed.length > 0 ? breachFeed[breachFeed.length - 1] : null;

    const stepWin = (delta) => {
      if (windows.length < 2) return;
      const next = (activeIdx + delta + windows.length) % windows.length;
      setActiveWinId(windows[next].id);
    };

    const toggleMobileCalc = () => {
      setCalcOpen((o) => {
        if (!o) setChatOpen(false);
        return !o;
      });
    };

    const toggleMobileChat = () => {
      setChatOpen((o) => {
        if (!o) setCalcOpen(false);
        return !o;
      });
    };

    return (
      <div className="desktop mobile-desktop">
        <DesktopBg pulseKey={pulseKey} />

        <header className="mobile-hud">
          <div className="mobile-hud-top">
            <span className="tb-room">[{room.code}]</span>
            <div className="tb-scores">{scorePills}</div>
            <div className="mobile-hud-utils">
              <button
                type="button"
                className="tb-icon-btn"
                onClick={onCycleTheme}
                title={`Switch phosphor theme (${theme})`}
                aria-label="Switch theme"
              >
                ◐
              </button>
              <button
                type="button"
                className="tb-icon-btn"
                onClick={onToggleMute}
                title={muted ? 'Unmute audio' : 'Mute audio'}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              >
                {muted ? '🔇' : '🔊'}
              </button>
              {isHost ? (
                <button type="button" className="stopbtn" onClick={() => socket.emit('stop')}>
                  abort
                </button>
              ) : null}
            </div>
          </div>

          {matchPointLeader ? (
            <div className="mobile-match-point">
              ⚡ MATCH POINT — {matchPointLeader.name} needs 1 more!
            </div>
          ) : null}

          {windows.length > 1 ? (
            <div className="mobile-tabs" role="tablist" aria-label="Open challenges">
              {windows.map((w, idx) => (
                <button
                  key={w.id}
                  type="button"
                  role="tab"
                  aria-selected={activeWin && w.id === activeWin.id}
                  className={`mobile-tab ${activeWin && w.id === activeWin.id ? 'on' : ''} ${
                    w.solved ? (w.solved.youWon ? 'solved-you' : 'solved') : ''
                  }`}
                  onClick={() => setActiveWinId(w.id)}
                >
                  <span className="mt-idx">{idx + 1}</span>
                  <span className="mt-label">{typeLabel(w.challenge.type)}</span>
                  {w.solved ? <span className="mt-check">{w.solved.youWon ? '✓' : '·'}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </header>

        {latestBreach ? (
          <div className="mobile-breach-toast" aria-live="polite">
            <div key={latestBreach.id} className={`bf-item ${latestBreach.youWon ? 'you' : ''}`}>
              <span className="bf-time">{(latestBreach.solveMs / 1000).toFixed(1)}s</span>
              <span className="bf-who">
                {latestBreach.isBot ? '[CPU] ' : ''}
                {latestBreach.winnerName}
              </span>
              <span className="bf-what">cracked {typeLabel(latestBreach.type)}</span>
              {latestBreach.streak >= 2 ? <span className="bf-streak">🔥{latestBreach.streak}x</span> : null}
            </div>
          </div>
        ) : null}

        <main className="mobile-stage">
          {activeWin ? (
            <Window key={activeWin.id} win={activeWin} onFocus={onFocus} mobile />
          ) : (
            <div className="desktop-idle">// spawning challenge terminals…</div>
          )}
        </main>

        {calcOpen || chatOpen ? (
          <div
            className="mobile-sheet-backdrop"
            onClick={() => {
              setCalcOpen(false);
              setChatOpen(false);
            }}
          >
            <div className="mobile-sheet-wrap" onClick={(e) => e.stopPropagation()}>
              {calcOpen ? <Calculator mobile onClose={() => setCalcOpen(false)} /> : null}
              {chatOpen ? (
                <Chat
                  mode="game"
                  mobile
                  open={chatOpen}
                  onClose={() => setChatOpen(false)}
                  messages={messages}
                  onSend={onChat}
                  you={you}
                />
              ) : null}
            </div>
          </div>
        ) : null}

        <footer className="mobile-dock">
          <button
            type="button"
            className={`tb-app mobile-dock-btn ${calcOpen ? 'on' : ''}`}
            onClick={toggleMobileCalc}
          >
            calc.exe
          </button>
          <button
            type="button"
            className={`tb-app mobile-dock-btn ${chatOpen ? 'on' : ''}`}
            onClick={toggleMobileChat}
          >
            chat{unreadChat > 0 ? ` (${unreadChat})` : ''}
          </button>
          {windows.length > 1 ? (
            <div className="mobile-dock-nav">
              <button type="button" className="tb-icon-btn" onClick={() => stepWin(-1)} aria-label="Previous challenge">
                ‹
              </button>
              <span className="mobile-dock-count">
                {activeIdx + 1}/{windows.length}
              </span>
              <button type="button" className="tb-icon-btn" onClick={() => stepWin(1)} aria-label="Next challenge">
                ›
              </button>
            </div>
          ) : null}
        </footer>
      </div>
    );
  }

  return (
    <div className="desktop">
      <DesktopBg pulseKey={pulseKey} />
      <div className="desktop-watermark">uberhacker_OS</div>

      {matchPointLeader ? (
        <div className="match-point-banner">
          ⚡ MATCH POINT — {matchPointLeader.name} needs 1 more!
        </div>
      ) : null}

      {breachFeed.length > 0 ? (
        <div className="breach-feed" aria-live="polite">
          {breachFeed.map((item) => (
            <div key={item.id} className={`bf-item ${item.youWon ? 'you' : ''}`}>
              <span className="bf-time">{(item.solveMs / 1000).toFixed(1)}s</span>
              <span className="bf-who">
                {item.isBot ? '[CPU] ' : ''}
                {item.winnerName}
              </span>
              <span className="bf-what">cracked {typeLabel(item.type)}</span>
              {item.streak >= 2 ? <span className="bf-streak">🔥{item.streak}x</span> : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="windows">
        {windows.map((w) => (
          <Window key={w.id} win={w} onFocus={onFocus} />
        ))}
        {windows.length === 0 ? (
          <div className="desktop-idle">// spawning challenge terminals…</div>
        ) : null}
        {calcOpen ? <Calculator onClose={() => setCalcOpen(false)} /> : null}
        <Chat mode="game" messages={messages} onSend={onChat} you={you} />
      </div>

      <footer className="taskbar">
        <span className="tb-brand glitch" data-text="uberhacker">
          uberhacker
        </span>
        <span className="tb-room">[{room.code}]</span>

        <button
          type="button"
          className={`tb-app ${calcOpen ? 'on' : ''}`}
          onClick={() => setCalcOpen((o) => !o)}
          title="Toggle Programmer Calculator"
        >
          calc
        </button>
        <button
          type="button"
          className="tb-app"
          onClick={onTile}
          title="Neatly arrange open challenge windows"
        >
          tile
        </button>

        <div className="tb-scores">{scorePills}</div>

        <button
          type="button"
          className="tb-icon-btn"
          onClick={onCycleTheme}
          title={`Switch phosphor theme (${theme})`}
        >
          ◐
        </button>
        <button
          type="button"
          className="tb-icon-btn"
          onClick={onToggleMute}
          title={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? '🔇' : '🔊'}
        </button>

        {isHost ? (
          <button type="button" className="stopbtn" onClick={() => socket.emit('stop')}>
            abort
          </button>
        ) : null}
        <Clock />
      </footer>
    </div>
  );
}
