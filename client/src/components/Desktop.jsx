import React, { useEffect, useState } from 'react';
import { socket } from '../socket';
import Window from './Window.jsx';
import Calculator from './Calculator.jsx';
import Chat from './Chat.jsx';
import DesktopBg from './DesktopBg.jsx';
import { typeLabel } from './Scoreboard.jsx';
import { config } from '../config';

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
  const [calcOpen, setCalcOpen] = useState(config.calculatorOpenByDefault);

  const matchPointLeader = room.players.find((p) => p.score === target - 1 && target > 1);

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

        <div className="tb-scores">
          {room.players.map((p) => {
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
          })}
        </div>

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
