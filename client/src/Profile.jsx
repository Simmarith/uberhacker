import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { socket } from './socket';
import ClearEffects from './ClearEffects.jsx';

const key = 'uberhacker.save';
const Profile = createContext(null);
export const useSave = () => useContext(Profile);
export const change = patch => socket.emit('preferences', patch);

function auth() {
  try {
    const get = suffix => localStorage.getItem('uberhacker.' + suffix);
    const token = get('save');
    if (token) return { token };
    return { legacy: { handle: get('handle'), theme: get('theme'), muted: get('muted') === '1',
      presets: JSON.parse(get('lobby-presets') || '[]') } };
  } catch { return {}; }
}

export function SaveProvider({ children }) {
  const [save, setSave] = useState(null);
  const [notice, setNotice] = useState('');
  const fxRef = useRef(null);
  useEffect(() => {
    let previous, timer, rewards, imports = 0;
    function receive(data) {
      const { profile, token, error } = data;
      if (data.rewards) rewards = data.rewards;
      let message = error;
      socket.auth = { token };
      try {
        if (data.invalid) localStorage.setItem(key + '.rejected', localStorage.getItem(key));
        localStorage.setItem(key, token);
        for (const suffix of ['handle','theme','muted','lobby-presets']) localStorage.removeItem('uberhacker.' + suffix);
      } catch { message = 'Storage unavailable. Export your save before leaving.'; }
      if (previous && !message) {
        const earned = rewards.filter(r => profile.earned.includes(r.id) && !previous.earned.includes(r.id));
        if (earned.length) {
          const extra = earned.length > 2 ? ' +' + (earned.length - 2) + ' more' : '';
          message = 'Unlocked · ' + earned.slice(0, 2).map(r => r.slot ? cosmeticName(r) : r.name).join(' + ') + extra;
        }
      }
      previous = profile;
      if (data.imported) imports++;
      setSave({ ...data, rewards, imports });
      if (message) {
        setNotice(message);
        clearTimeout(timer);
        timer = setTimeout(() => setNotice(''), 4000);
      }
    }
    function round(r) {
      const effect = r.clearEffect;
      if (!effect) return;
      // Measure before the result replaces the challenge and changes its height.
      const el = document.querySelector(`[data-challenge-id="${CSS.escape(r.challengeId)}"]`);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      fxRef.current?.trigger(effect, rect, el);
    }
    socket.auth = auth();
    socket.on('profile', receive);
    socket.on('roundResult', round);
    socket.connect();
    return () => {
      clearTimeout(timer);
      socket.off('profile', receive);
      socket.off('roundResult', round);
      socket.disconnect();
    };
  }, []);
  return <Profile.Provider value={save}>
    {children}
    {notice && <div role="status" className="unlock">{notice}</div>}
    <ClearEffects ref={fxRef} />
  </Profile.Provider>;
}

export function Achievements({ home }) {
  const save = useSave();
  const dialog = useRef();
  const [error, setError] = useState('');
  const [category, setCategory] = useState('Career');
  if (!save) return null;
  const { profile: p, rewards, token } = save;
  const earned = new Set(p.earned);
  const cosmetics = rewards.filter(r => r.slot);
  const showingCosmetics = category === 'Cosmetics';
  async function restore(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 130000) throw Error();
      const data = (await file.text()).trim();
      if (confirm('Replace your progress and settings with this save?')) {
        setError('');
        socket.emit('importSave', data);
      }
    } catch { setError('Cannot read this save file.'); }
  }
  return <>
    <button className="chip on util-btn" onClick={() => dialog.current.showModal()} aria-label="Achievements and saves">🏆 {p.earned.length}/{rewards.length}</button>
    <dialog className="trophies" ref={dialog} aria-label="Achievements">
      <button className="chip" style={{ float:'right' }} onClick={() => dialog.current.close()}>Close</button>
      <h2>Achievements</h2>
      <p>{p.earned.length} of {rewards.length} tiers complete</p>
      <div className="achievement-groups" role="group" aria-label="Achievement menu sections">
        {Object.entries(categories).map(([name, stats]) => {
          const group = rewards.filter(r => stats.includes(r.stat));
          return <button key={name} className={'chip ' + (category === name ? 'on' : '')}
            aria-pressed={category === name} onClick={() => setCategory(name)}>
            {name}<small>{group.filter(r => earned.has(r.id)).length}/{group.length}</small>
          </button>;
        })}
        <button className={'chip cosmetics-section ' + (showingCosmetics ? 'on' : '')}
          aria-pressed={showingCosmetics} onClick={() => setCategory('Cosmetics')}>
          Cosmetics <small>{cosmetics.filter(r => earned.has(r.id)).length}/{cosmetics.length} unlocked</small>
        </button>
      </div>
      {showingCosmetics
        ? <Cosmetics rewards={cosmetics} earned={earned} profile={p} />
        : categories[category].map(stat => (
          <Track key={stat} title={tracks[stat][0]} description={tracks[stat][1]} earned={earned}
            value={p[stat]} tiers={rewards.filter(r => r.stat === stat)} />
        ))}
      <p><a download="uberhacker.jwt" href={'data:text/plain,' + token}>↓ Export save</a></p>
      {home ? <label>Import save <input type="file" onChange={restore} /></label> : <small>Import from the home screen.</small>}
      <p role="status">{error || save.error}</p>
    </dialog>
  </>;
}

const cosmeticSlots = {
  shader: 'Name shaders',
  effect: 'Clear effects',
  badge: 'Badges',
};

function cosmeticName(reward) {
  return reward.label ?? (reward.slot === 'badge' ? reward.name : reward.item);
}

function Cosmetics({ rewards, earned, profile }) {
  const preview = useRef(null);
  return <>
    <ClearEffects ref={preview} />
    {Object.entries(cosmeticSlots).map(([slot, title]) => (
    <section key={slot} className="cosmetic-group">
      <h3>{title}</h3>
      <ul>
        {rewards.filter(r => r.slot === slot).map(r => {
          const unlocked = earned.has(r.id);
          const active = profile.gear[slot] === r.item;
          const name = cosmeticName(r);
          const goal = r.goal.toLocaleString();
          return <li className="reward" key={r.id}>
            <span className="reward-preview" aria-hidden="true">
              {slot === 'shader' && <span className={'name-shader ' + r.item}>Aa</span>}
              {slot === 'effect' && <span className={'reward-effect ' + r.item} />}
              {slot === 'badge' && r.item}
            </span>
            <div className="reward-info">
              <b>{name}</b>
              {slot === 'effect' && <button className="chip effect-preview"
                aria-label={'Preview ' + name}
                onClick={event => {
                  const row = event.currentTarget.closest('.reward');
                  preview.current?.trigger(r.item, row.getBoundingClientRect(), row);
                }}>Preview</button>}
              <small>{tracks[r.stat][0]} · {unlocked ? goal : profile[r.stat].toLocaleString() + ' / ' + goal}</small>
            </div>
            {unlocked
              ? <button className={'chip ' + (active ? 'on' : '')}
                  aria-label={(active ? 'Unequip ' : 'Equip ') + name}
                  onClick={() => change({ toggle: r.id })}>{active ? 'Unequip' : 'Equip'}</button>
              : <small className="reward-locked">Locked</small>}
          </li>;
        })}
      </ul>
    </section>
    ))}
  </>;
}

const categories = {
  Career: ['wins', 'clears', 'streak', 'perfect', 'days'],
  Social: ['multiplayerDays', 'roomDays', 'sportsmanship', 'hostDays', 'party'],
  Mastery: ['practice', 'variety', 'hard', 'quick', 'dailyStreak'],
  Rivals: ['versus', 'botWins', 'closeWins', 'marathons', 'comeback'],
};

const tracks = {
  wins: ['Match wins', 'Win matches in solo or multiplayer.'],
  clears: ['Challenge clears', 'Clear challenges in matches. Practice is excluded.'],
  streak: ['Best streak', 'Clear consecutive challenges in one match before anyone else scores.'],
  perfect: ['Flawless wins', 'Win with at least five clears and no wrong answers.'],
  days: ['Active days', 'Clear a challenge on distinct UTC dates. Days can be nonconsecutive.'],
  multiplayerDays: ['Multiplayer regular', 'Clear a challenge with another human in the room on different UTC days.'],
  roomDays: ['Team chat', 'Chat in a game room on different UTC days.'],
  sportsmanship: ['Good sport', 'Say “GG” or “good game” after your match. Once per UTC day.'],
  hostDays: ['Party planner', 'Clear a challenge as host with another human present. Once per UTC day.'],
  party: ['Full house', 'Set a record for humans in the room when you score, including you.'],
  practice: ['Warm-up', 'Solve challenges in practice mode.'],
  variety: ['All-rounder', 'Clear different game types in matches. Base conversions count as one type.'],
  hard: ['Hard mode', 'Clear match challenges set to hard difficulty.'],
  quick: ['Quick draw', 'Clear match challenges within five seconds of opening.'],
  dailyStreak: ['Daily ritual', 'Set a record for consecutive UTC days with a match clear.'],
  versus: ['Rivalry', 'Win matches with another human in the room.'],
  botWins: ['Machine breaker', 'Win matches against at least one hard CPU.'],
  closeWins: ['Photo finish', 'Win by a single point in a match to five or more.'],
  marathons: ['Marathon', 'Win matches to 25 points or more.'],
  comeback: ['Against the odds', 'Set a record for the largest point deficit you overcome to win.'],
};

function Track({ title, description, earned, value, tiers }) {
  const completed = tiers.filter(r => earned.has(r.id)).length;
  const next = tiers[completed];
  return <section className="track">
    <div><b>{title}</b><small>{next ? `Tier ${completed}/${tiers.length}` : '✓ Complete'}</small></div>
    <progress aria-label={title} value={value} max={next?.goal || value || 1} />
    <div><span>{description}</span><small>{value.toLocaleString()}{next && ' / ' + next.goal.toLocaleString()}</small></div>
  </section>;
}
