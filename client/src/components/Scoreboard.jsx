import React from 'react';

const TYPE_LABELS = {
  fastType: 'Fast Type',
  hexMatrix: 'Hex Breach',
  cipherCrack: 'Cipher Shift',
  getNet: 'Network Addr',
  broadcast: 'Broadcast Addr',
  convert: 'Base Convert',
  hexToDec: 'Hex → Dec',
  decToHex: 'Dec → Hex',
  binToDec: 'Bin → Dec',
  xor: 'Bitwise XOR',
  portKnock: 'Port Knock',
  gitReparent: 'Git Re-Parent',
  phishHunter: 'Phish Hunter',
  packetSniffer: 'Packet Sniffer',
  accessControl: 'Access Control',
  hashHunt: 'Hash Hunt',
};

const TIER_CYCLE = ['easy', 'normal', 'hard'];
const TIER_SHORT = { easy: 'kiddie', normal: 'runner', hard: '0-day' };

export function typeLabel(t) {
  return TYPE_LABELS[t] || t;
}

export default function Scoreboard({
  players = [],
  you,
  target,
  isHost = false,
  canEditBots = false,
  onAddBot,
  onRemoveBot,
  onCycleBotTier,
}) {
  const botCount = players.filter((p) => p.isBot).length;

  return (
    <div className="scoreboard">
      <div className="scoreboard-head">
        <span>roster ({players.length})</span>
        {target ? <span>first to {target}</span> : null}
      </div>

      <ul>
        {players.map((p) => {
          const nextTier = TIER_CYCLE[(TIER_CYCLE.indexOf(p.tier || 'normal') + 1) % TIER_CYCLE.length];
          const shader = p.gear?.shader;
          return (
            <li key={p.id} className={`${p.id === you ? 'me' : ''} ${p.isBot ? 'bot' : ''}`}>
              <span className="pname">
                {p.isHost ? <span className="host-star" title="host">★</span> : null}
                {p.isBot ? <span className="cpu-badge">CPU</span> : null}
                <span className={'pname-text' + (shader ? ' name-shader ' + shader : '')}>{p.gear?.badge}{p.name}</span>
                {p.id === you ? <span className="you-tag">you</span> : null}
                {p.isBot && p.tier ? (
                  isHost && canEditBots && onCycleBotTier ? (
                    <button
                      type="button"
                      className={`tier-pill tier-${p.tier}`}
                      onClick={() => onCycleBotTier(p.id, nextTier)}
                      title="Click to change CPU difficulty"
                    >
                      {TIER_SHORT[p.tier] || p.tier}
                    </button>
                  ) : (
                    <span className={`tier-pill tier-${p.tier}`}>
                      {TIER_SHORT[p.tier] || p.tier}
                    </span>
                  )
                ) : null}
              </span>

              <span className="prow-right">
                <span className="pscore">{p.score}</span>
                {isHost && canEditBots && p.isBot && onRemoveBot ? (
                  <button
                    type="button"
                    className="bot-remove"
                    onClick={() => onRemoveBot(p.id)}
                    title="Remove CPU"
                  >
                    ×
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>

      {isHost && canEditBots && onAddBot ? (
        <div className="bot-add-bar">
          <span className="bot-add-label">+ add cpu</span>
          <div className="bot-add-btns">
            <button
              type="button"
              className="chip tier-easy"
              disabled={botCount >= 5}
              onClick={() => onAddBot('easy')}
              title="Add Script Kiddie CPU (chill)"
            >
              kiddie
            </button>
            <button
              type="button"
              className="chip tier-normal"
              disabled={botCount >= 5}
              onClick={() => onAddBot('normal')}
              title="Add Netrunner CPU (balanced)"
            >
              runner
            </button>
            <button
              type="button"
              className="chip tier-hard"
              disabled={botCount >= 5}
              onClick={() => onAddBot('hard')}
              title="Add Zero-Day CPU (brutal)"
            >
              0-day
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
