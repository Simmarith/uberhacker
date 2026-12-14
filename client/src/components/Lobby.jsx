import React, { useEffect, useRef, useState } from 'react';
import { socket } from '../socket';
import Scoreboard, { typeLabel } from './Scoreboard.jsx';
import Chat from './Chat.jsx';
import Practice from './Practice.jsx';
import Slider from './Slider.jsx';
import { THEMES } from '../theme';

const PRESET_DEFAULTS = {
  easy: {
    words: 1, cidrs: '8, 16, 24', maxNum: 15, bits: 4, xorMax: 15,
    knockPorts: 1, knockOffset: 60, reparent: { commits: 5, prefix: 6 },
    choices: 3, hashPrefix: 5, cipherShiftMax: 9, matrixSize: 4, matrixSeq: 2,
  },
  normal: {
    words: 2, cidrs: '8, 16, 24', maxNum: 255, bits: 8, xorMax: 255,
    knockPorts: 2, knockOffset: 220, reparent: { commits: 8, prefix: 8 },
    choices: 4, hashPrefix: 7, cipherShiftMax: 18, matrixSize: 5, matrixSeq: 3,
  },
  hard: {
    words: 4, cidrs: '12, 18, 20, 26, 28, 30', maxNum: 4095, bits: 12, xorMax: 4095,
    knockPorts: 4, knockOffset: 800, reparent: { commits: 14, prefix: 10 },
    choices: 5, hashPrefix: 10, cipherShiftMax: 25, matrixSize: 6, matrixSeq: 4,
  },
};

const DIFFICULTY_SETTINGS = [
  { game: 'fastType', key: 'words', label: 'words', min: 1, max: 10 },
  { game: 'hexMatrix', key: 'matrixSize', label: 'grid size', min: 3, max: 7 },
  { game: 'hexMatrix', key: 'matrixSeq', label: 'target bytes', min: 2, max: 6 },
  { game: 'cipherCrack', key: 'cipherShiftMax', label: 'max ROT shift', min: 2, max: 25 },
  { game: 'getNet', key: 'cidrs', label: 'CIDR prefixes', type: 'text' },
  { game: 'broadcast', key: 'cidrs', label: 'CIDR prefixes', type: 'text' },
  { game: 'convert', key: 'maxNum', label: 'max decimal', min: 1, max: 65535 },
  { game: 'convert', key: 'bits', label: 'binary bits', min: 1, max: 16 },
  { game: 'xor', key: 'xorMax', label: 'max operand', min: 1, max: 65535 },
  { game: 'portKnock', key: 'knockPorts', label: 'ports', min: 1, max: 8 },
  { game: 'portKnock', key: 'knockOffset', label: 'dial offset', min: 0, max: 5000 },
  { game: 'gitReparent', key: 'commits', label: 'commits', min: 2, max: 30 },
  { game: 'gitReparent', key: 'prefix', label: 'SHA prefix', min: 1, max: 10 },
  { game: 'packetSniffer', key: 'choices', label: 'packets', min: 2, max: 6 },
  { game: 'accessControl', key: 'choices', label: 'policies', min: 2, max: 6 },
  { game: 'hashHunt', key: 'choices', label: 'digests', min: 2, max: 6 },
  { game: 'hashHunt', key: 'hashPrefix', label: 'digest prefix', min: 1, max: 32 },
];

const CATEGORY_LABELS = {
  all: 'All',
  reflex: 'Reflex',
  security: 'Security',
  crypto: 'Crypto',
  network: 'Network',
  math: 'Math',
};

const presetPlaceholder = (key, effectiveDifficulty) => {
  const defaults = PRESET_DEFAULTS[effectiveDifficulty];
  if (!defaults) return '';
  const v = defaults[key] ?? defaults.reparent?.[key];
  return v != null ? String(v) : '';
};

export default function Lobby({
  room,
  you,
  isHost,
  types,
  conversionTypes,
  difficulties,
  meta = {},
  presets = [],
  messages,
  onChat,
  onLeave,
  serverStats = {},
  muted,
  onToggleMute,
  theme,
  onSelectTheme,
}) {
  const [activeTab, setActiveTab] = useState('setup'); // 'setup' | 'practice'
  const [practiceType, setPracticeType] = useState(types[0] || 'fastType');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [editingGame, setEditingGame] = useState(null); // single clean inline drawer
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);

  const [target, setTarget] = useState(room.config?.targetScore || 7);
  const [concurrent, setConcurrent] = useState(room.config?.concurrent || 3);
  const [difficulty, setDifficulty] = useState(room.config?.difficulty || 'normal');
  const [gameDifficulties, setGameDifficulties] = useState(room.config?.gameDifficulties || {});
  const [difficultySettings, setDifficultySettings] = useState(room.config?.difficultySettings || {});
  const [selected, setSelected] = useState(() => new Set(room.config?.types || types));
  const [selectedConversions, setSelectedConversions] = useState(
    () => new Set(room.config?.conversionTypes || conversionTypes)
  );

  const [presetName, setPresetName] = useState('');
  const [savedPresets, setSavedPresets] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('uberhacker.lobby-presets') || '[]');
    } catch {
      return [];
    }
  });
  const [copyToast, setCopyToast] = useState('');
  const [inviteToast, setInviteToast] = useState('');
  const syncReadyRef = useRef(false);

  // When a non-host receives updated room.config from the host, keep local state synced!
  useEffect(() => {
    if (isHost || !room.config) return;
    setTarget(room.config.targetScore || 7);
    setConcurrent(room.config.concurrent || 3);
    setDifficulty(room.config.difficulty || 'normal');
    setGameDifficulties(room.config.gameDifficulties || {});
    setDifficultySettings(room.config.difficultySettings || {});
    if (Array.isArray(room.config.types)) setSelected(new Set(room.config.types));
    if (Array.isArray(room.config.conversionTypes)) {
      setSelectedConversions(new Set(room.config.conversionTypes));
    }
  }, [isHost, room.config]);

  // Host live-syncs config to the room so guests see every change in real time
  useEffect(() => {
    if (!isHost) return;
    if (!syncReadyRef.current) {
      syncReadyRef.current = true;
      return;
    }
    const t = setTimeout(() => {
      const chosen = [...selected];
      socket.emit('updateConfig', {
        targetScore: target,
        concurrent,
        difficulty,
        difficultySettings,
        gameDifficulties,
        types: chosen.length ? chosen : types,
        conversionTypes: [...selectedConversions],
      });
    }, 120);
    return () => clearTimeout(t);
  }, [isHost, target, concurrent, difficulty, difficultySettings, gameDifficulties, selected, selectedConversions, types]);

  const persistPresets = (next) => {
    setSavedPresets(next);
    try {
      localStorage.setItem('uberhacker.lobby-presets', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleGame = (t) => {
    if (!isHost) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  };

  const applyPlaylist = (presetTypes) => {
    if (!isHost) return;
    setSelected(new Set(presetTypes.filter((t) => types.includes(t))));
  };

  const applyDifficultyPreset = (preset) => {
    if (!isHost) return;
    setDifficulty(preset);
    setGameDifficulties({});
    setDifficultySettings({});
  };

  const toggleConversion = (t) => {
    if (!isHost) return;
    setSelectedConversions((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  };

  const start = () => {
    const chosen = [...selected];
    socket.emit('start', {
      targetScore: target,
      concurrent,
      difficulty,
      difficultySettings,
      gameDifficulties,
      types: chosen.length ? chosen : types,
      conversionTypes: [...selectedConversions],
    });
  };

  const copyInviteLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(room.code)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        setCopyToast('Link copied!');
        setTimeout(() => setCopyToast(''), 2000);
      });
    } else {
      setCopyToast(url);
      setTimeout(() => setCopyToast(''), 3000);
    }
  };

  const pingLounge = () => {
    socket.emit('broadcastInvite', (res) => {
      if (res && res.ok) {
        setInviteToast('Invite sent to #lounge!');
      } else {
        setInviteToast((res && res.error) || 'Could not ping lounge');
      }
      setTimeout(() => setInviteToast(''), 2600);
    });
  };

  const savePreset = () => {
    const name = presetName.trim().slice(0, 32);
    if (!name) return;
    const data = {
      name,
      target,
      concurrent,
      difficulty,
      gameDifficulties,
      difficultySettings,
      types: [...selected],
      conversionTypes: [...selectedConversions],
    };
    persistPresets([...savedPresets.filter((p) => p.name !== name), data]);
    setPresetName('');
  };

  const loadPreset = (preset) => {
    setTarget(preset.target || 7);
    setConcurrent(preset.concurrent || 3);
    setDifficulty(preset.difficulty || 'normal');
    setGameDifficulties(preset.gameDifficulties || {});
    setDifficultySettings(preset.difficultySettings || {});
    setSelected(new Set(preset.types || types));
    setSelectedConversions(new Set(preset.conversionTypes || conversionTypes));
    setEditingGame(null);
  };

  const tryInPractice = (t) => {
    setPracticeType(t);
    setActiveTab('practice');
  };

  // Detect if current selection matches one of the curated playlists
  const activePresetId = (() => {
    for (const p of presets) {
      const pSet = new Set(p.types.filter((t) => types.includes(t)));
      if (pSet.size === selected.size && [...pSet].every((t) => selected.has(t))) {
        return p.id;
      }
    }
    return null;
  })();

  const visibleTypes = types.filter((t) => {
    if (categoryFilter === 'all') return true;
    return meta[t]?.category === categoryFilter;
  });

  const isOver = room.state === 'over';
  const stats = room.lastMatchStats;
  const editingSettings = editingGame
    ? DIFFICULTY_SETTINGS.filter((s) => s.game === editingGame)
    : [];

  return (
    <div className="screen lobby-screen">
      <header className="topbar">
        <div className="logo small glitch" data-text="uberhacker">
          uberhacker
        </div>
        <div className="roomcode-group">
          <span className="roomcode">
            room: <b>{room.code}</b>
          </span>
          <button type="button" className="chip on" onClick={copyInviteLink} title="Copy direct join URL">
            {copyToast || '🔗 copy invite'}
          </button>
          {isHost ? (
            <button
              type="button"
              className="chip on"
              onClick={pingLounge}
              title="Post a clickable invite card into the global #lounge"
            >
              {inviteToast || `📣 invite #lounge (${serverStats.inLounge || 0})`}
            </button>
          ) : null}
        </div>

        <div className="topbar-right">
          <div className="theme-swatches">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`swatch-btn ${theme === t.id ? 'on' : ''}`}
                style={{ '--swatch': t.swatch }}
                onClick={() => onSelectTheme(t.id)}
                title={t.label}
              />
            ))}
          </div>
          <button type="button" className="chip on util-btn" onClick={onToggleMute} title="Toggle audio">
            {muted ? '🔇' : '🔊'}
          </button>
          <button type="button" className="chip leave-btn" onClick={onLeave}>
            ← leave
          </button>
        </div>
      </header>

      {isOver && room.winner ? (
        <section className="panel debrief">
          <div className="debrief-head">
            <div>
              <div className="debrief-tag">// MISSION DEBRIEF</div>
              <h2>
                🏆 {room.winner.name}
                {room.winner.isBot ? ' [CPU]' : ''} wins with {room.winner.score} pts!
              </h2>
            </div>
            {isHost ? (
              <button type="button" className="big rematch-btn" onClick={start}>
                &gt; rematch now
              </button>
            ) : null}
          </div>

          {stats ? (
            <>
              <div className="debrief-highlights">
                {stats.fastest ? (
                  <div className="dh-card">
                    <span>⚡ fastest breach</span>
                    <b>{(stats.fastest.ms / 1000).toFixed(2)}s</b>
                    <small>
                      {stats.fastest.playerName} · {typeLabel(stats.fastest.type)}
                    </small>
                  </div>
                ) : null}
                {stats.bestStreak ? (
                  <div className="dh-card">
                    <span>🔥 longest streak</span>
                    <b>{stats.bestStreak.streak}x</b>
                    <small>{stats.bestStreak.name}</small>
                  </div>
                ) : null}
                <div className="dh-card">
                  <span>◈ total breaches</span>
                  <b>{stats.totalSolves}</b>
                  <small>target {room.config?.targetScore}</small>
                </div>
              </div>

              <div className="debrief-table">
                <div className="dt-head">
                  <span>#</span>
                  <span>player</span>
                  <span>pts</span>
                  <span>avg</span>
                  <span>best</span>
                  <span>acc</span>
                </div>
                {stats.standings.map((s, idx) => (
                  <div key={s.id} className={`dt-row ${s.id === you ? 'me' : ''}`}>
                    <span>{idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}</span>
                    <span>
                      {s.isBot ? <em className="cpu-badge small">CPU</em> : null}
                      {s.name}
                    </span>
                    <b>{s.score}</b>
                    <span>{s.avgMs ? `${(s.avgMs / 1000).toFixed(1)}s` : '—'}</span>
                    <span>{s.fastestMs ? `${(s.fastestMs / 1000).toFixed(1)}s` : '—'}</span>
                    <span>{s.accuracy}%</span>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      <div className="layout">
        <main className="panel lobby-main">
          <div className="lobby-tabs">
            <button
              type="button"
              className={`lobby-tab ${activeTab === 'setup' ? 'on' : ''}`}
              onClick={() => setActiveTab('setup')}
            >
              ⚙ Match Setup
              <span className="tab-count">{selected.size}/{types.length}</span>
            </button>
            <button
              type="button"
              className={`lobby-tab ${activeTab === 'practice' ? 'on' : ''}`}
              onClick={() => setActiveTab('practice')}
            >
              ▶ Practice Arena
            </button>
            {isHost ? (
              <button type="button" className="start-inline-btn" onClick={start}>
                &gt; {isOver ? 'play again' : 'launch match'}
              </button>
            ) : (
              <span className="guest-wait">waiting for host (★)…</span>
            )}
          </div>

          {activeTab === 'practice' ? (
            <Practice
              types={types}
              difficulties={difficulties}
              defaultDifficulty={difficulty}
              initialType={practiceType}
              meta={meta}
            />
          ) : (
            <div className="setup-flow">
              {/* Compact Match Rules Strip */}
              <div className="rules-strip">
                <div className="rule-item">
                  <span>target score</span>
                  {isHost ? (
                    <div className="stepper">
                      <button type="button" onClick={() => setTarget((v) => Math.max(1, Number(v) - 1))}>−</button>
                      <input
                        type="number"
                        min="1"
                        max="50"
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                      />
                      <button type="button" onClick={() => setTarget((v) => Math.min(50, Number(v) + 1))}>+</button>
                    </div>
                  ) : (
                    <b>{target} pts</b>
                  )}
                </div>

                <div className="rule-item">
                  <span>open windows</span>
                  {isHost ? (
                    <div className="stepper">
                      <button type="button" onClick={() => setConcurrent((v) => Math.max(1, Number(v) - 1))}>−</button>
                      <input
                        type="number"
                        min="1"
                        max="6"
                        value={concurrent}
                        onChange={(e) => setConcurrent(e.target.value)}
                      />
                      <button type="button" onClick={() => setConcurrent((v) => Math.min(6, Number(v) + 1))}>+</button>
                    </div>
                  ) : (
                    <b>{concurrent}</b>
                  )}
                </div>

                <div className="rule-item">
                  <span>difficulty</span>
                  <div className="seg-group">
                    {difficulties.map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={!isHost}
                        className={`seg-btn ${difficulty === d ? 'on' : ''}`}
                        onClick={() => applyDifficultyPreset(d)}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rule-item">
                  <span>visibility</span>
                  {isHost ? (
                    <button
                      type="button"
                      className={`chip ${room.public ? 'on' : ''}`}
                      onClick={() => socket.emit('setPublic', { public: !room.public })}
                    >
                      {room.public ? '🌐 public' : '🔒 private'}
                    </button>
                  ) : (
                    <b>{room.public ? '🌐 public' : '🔒 private'}</b>
                  )}
                </div>
              </div>

              {/* Curated Game Mix Playlists */}
              <div className="mix-header">
                <div>
                  <div className="setting-label">
                    game mix — {selected.size} of {types.length} active
                  </div>
                  <p className="mix-sub">
                    {isHost
                      ? 'Pick a playlist or click any card below to toggle it in or out of rotation.'
                      : 'Live match rotation configured by the host. Click ▶ on any card to practice it!'}
                  </p>
                </div>
                {isHost ? (
                  <div className="mix-quick-btns">
                    <button type="button" className="chip" onClick={() => setSelected(new Set(types))}>
                      all
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => setShowSavedDrawer((s) => !s)}
                    >
                      {showSavedDrawer ? 'hide presets' : `saved (${savedPresets.length})`}
                    </button>
                  </div>
                ) : null}
              </div>

              {isHost && presets.length > 0 ? (
                <div className="playlist-bar">
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`playlist-pill ${activePresetId === p.id ? 'on' : ''}`}
                      onClick={() => applyPlaylist(p.types)}
                      title={p.desc}
                    >
                      <b>{p.name}</b>
                      <span>{p.types.length} games</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {isHost && showSavedDrawer ? (
                <div className="saved-drawer">
                  <div className="preset-controls">
                    <input
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="save current mix as…"
                    />
                    <button className="chip on" onClick={savePreset} type="button">
                      save
                    </button>
                  </div>
                  {savedPresets.length > 0 ? (
                    <div className="preset-list">
                      {savedPresets.map((preset) => (
                        <span key={preset.name}>
                          <button className="chip on" onClick={() => loadPreset(preset)} type="button">
                            {preset.name}
                          </button>
                          <button
                            className="chip"
                            onClick={() =>
                              persistPresets(savedPresets.filter((item) => item.name !== preset.name))
                            }
                            type="button"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="hint">// no custom presets saved yet</span>
                  )}
                </div>
              ) : null}

              {/* Category filter tabs */}
              <div className="cat-bar">
                {Object.entries(CATEGORY_LABELS).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    className={`cat-pill ${categoryFilter === cat ? 'on' : ''}`}
                    onClick={() => setCategoryFilter(cat)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Unified Visual Game Card Grid */}
              <div className="game-card-grid">
                {visibleTypes.map((t) => {
                  const isOn = selected.has(t);
                  const info = meta[t] || {};
                  const customDiff = gameDifficulties[t];
                  const hasCustomKnobs =
                    difficultySettings[t] && Object.keys(difficultySettings[t]).length > 0;
                  const isEditing = editingGame === t;
                  return (
                    <div
                      key={t}
                      className={`game-card ${isOn ? 'on' : 'off'} ${isHost ? 'interactive' : ''} ${
                        isEditing ? 'editing' : ''
                      }`}
                      onClick={() => isHost && toggleGame(t)}
                    >
                      <div className="gc-top">
                        <span className="gc-check" aria-hidden="true">
                          {isOn ? '✓' : '+'}
                        </span>
                        <span className="gc-icon">{info.icon || '▸'}</span>
                        <span className="gc-name">{info.label || typeLabel(t)}</span>
                        <span className="gc-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="gc-mini-btn"
                            onClick={() => tryInPractice(t)}
                            title={`Practice ${info.label || typeLabel(t)}`}
                          >
                            ▶
                          </button>
                          {isHost ? (
                            <button
                              type="button"
                              className={`gc-mini-btn ${isEditing || customDiff || hasCustomKnobs ? 'accent' : ''}`}
                              onClick={() => setEditingGame(isEditing ? null : t)}
                              title="Fine-tune game difficulty & settings"
                            >
                              ⚙
                            </button>
                          ) : null}
                        </span>
                      </div>
                      <p className="gc-desc">{info.short || ''}</p>
                      <div className="gc-foot">
                        {info.category ? <span className="gc-cat">{info.category}</span> : null}
                        {customDiff ? (
                          <span className={`wdiff diff-${customDiff}`}>{customDiff}</span>
                        ) : null}
                        {hasCustomKnobs ? <span className="gc-tuned">tuned</span> : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Clean On-Demand Advanced Settings Drawer for ONE selected game */}
              {isHost && editingGame ? (
                <div className="tune-drawer">
                  <div className="tune-head">
                    <span>
                      ⚙ Tuning: <b>{meta[editingGame]?.label || typeLabel(editingGame)}</b>
                    </span>
                    <button type="button" className="chip" onClick={() => setEditingGame(null)}>
                      done
                    </button>
                  </div>

                  <div className="tune-row">
                    <span>override difficulty</span>
                    <div className="seg-group">
                      <button
                        type="button"
                        className={`seg-btn ${!gameDifficulties[editingGame] ? 'on' : ''}`}
                        onClick={() =>
                          setGameDifficulties((prev) => {
                            const next = { ...prev };
                            delete next[editingGame];
                            return next;
                          })
                        }
                      >
                        global ({difficulty})
                      </button>
                      {difficulties.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`seg-btn ${gameDifficulties[editingGame] === preset ? 'on' : ''}`}
                          onClick={() => {
                            setGameDifficulties((prev) => ({ ...prev, [editingGame]: preset }));
                            setDifficultySettings((prev) => ({ ...prev, [editingGame]: {} }));
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {editingGame === 'convert' ? (
                    <div className="tune-row">
                      <span>enabled directions</span>
                      <div className="typegrid">
                        {conversionTypes.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={`chip ${selectedConversions.has(c) ? 'on' : ''}`}
                            onClick={() => toggleConversion(c)}
                          >
                            {typeLabel(c)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {editingSettings.map((setting) => {
                    const eff = gameDifficulties[editingGame] || difficulty;
                    return (
                      <label key={setting.key} className="difficulty-input">
                        <span>{setting.label}</span>
                        {setting.type === 'text' ? (
                          <input
                            type="text"
                            value={difficultySettings[editingGame]?.[setting.key] ?? ''}
                            placeholder={presetPlaceholder(setting.key, eff)}
                            onChange={(e) =>
                              setDifficultySettings((prev) => ({
                                ...prev,
                                [editingGame]: { ...prev[editingGame], [setting.key]: e.target.value },
                              }))
                            }
                          />
                        ) : (
                          <Slider
                            min={setting.min}
                            max={setting.max}
                            value={difficultySettings[editingGame]?.[setting.key] ?? ''}
                            placeholder={presetPlaceholder(setting.key, eff)}
                            onChange={(e) =>
                              setDifficultySettings((prev) => ({
                                ...prev,
                                [editingGame]: { ...prev[editingGame], [setting.key]: e.target.value },
                              }))
                            }
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              ) : null}

              {isHost ? (
                <button className="big launch-btn" onClick={start} type="button">
                  &gt; {isOver ? 'play again' : 'launch breach'} ({selected.size || types.length} games · first to{' '}
                  {target})
                </button>
              ) : null}
            </div>
          )}
        </main>

        <aside>
          <Scoreboard
            players={room.players}
            you={you}
            target={target}
            isHost={isHost}
            canEditBots={room.state !== 'playing'}
            onAddBot={(tier) => socket.emit('addBot', { tier })}
            onRemoveBot={(botId) => socket.emit('removeBot', { botId })}
            onCycleBotTier={(botId, tier) => socket.emit('setBotTier', { botId, tier })}
          />
          <Chat mode="lobby" messages={messages} onSend={onChat} you={you} />
        </aside>
      </div>
    </div>
  );
}
