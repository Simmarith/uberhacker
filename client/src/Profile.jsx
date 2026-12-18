import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { socket } from './socket';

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
  const [burst, setBurst] = useState(null);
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
        if (earned.length) message = 'Unlocked · ' + earned.map(r => r.name).join(' + ');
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
      const effect = previous?.gear.effect;
      if (r.winnerId !== socket.id || !effect) return;
      // Measure before the result replaces the challenge and changes its height.
      const el = document.querySelector(`[data-challenge-id="${CSS.escape(r.challengeId)}"]`);
      if (!el) return;
      const { left, top, width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      setBurst({ id: r.challengeId, effect, origin: { left: left + width / 2, top: top + height / 2 } });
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
    {burst && <div aria-hidden key={burst.id} style={burst.origin} className={'burst ' + burst.effect} onAnimationEnd={() => setBurst(null)} />}
  </Profile.Provider>;
}

export function Achievements({ home }) {
  const save = useSave();
  const dialog = useRef();
  const [error, setError] = useState('');
  if (!save) return null;
  const { profile: p, rewards, token } = save;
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
    <dialog className="trophies" ref={dialog}>
      <button className="chip" style={{ float:'right' }} onClick={() => dialog.current.close()}>Close</button>
      <h2>Achievements</h2>
      <p>{p.clears} clears · {p.wins} wins · best streak {p.streak}</p>
      {Object.entries(tracks).map(([stat, [title, description]]) => (
        <Track key={stat} title={title} description={description} profile={p}
          value={p[stat]} tiers={rewards.filter(r => r.stat === stat)} />
      ))}
      <p><a download="uberhacker.jwt" href={'data:text/plain,' + token}>↓ Export save</a></p>
      {home ? <label>Import save <input type="file" onChange={restore} /></label> : <small>Import from the home screen.</small>}
      <p role="status">{error || save.error}</p>
    </dialog>
  </>;
}

const tracks = {
  wins: ['Match wins', 'Win matches in solo or multiplayer.'],
  clears: ['Challenge clears', 'Clear challenges in matches. Practice is excluded.'],
  streak: ['Best streak', 'Clear consecutive challenges in one match before anyone else scores.'],
  perfect: ['Flawless wins', 'Win with at least five clears and no wrong answers.'],
  days: ['Active days', 'Clear a challenge on distinct UTC dates. Days can be nonconsecutive.'],
};

function Track({ title, description, profile, value, tiers }) {
  const completed = tiers.filter(r => profile.earned.includes(r.id)).length;
  const next = tiers[completed];
  return <details className="track">
    <summary>
      {title} · {completed}/{tiers.length}
      <small>{next ? value.toLocaleString() + ' / ' + next.goal.toLocaleString() + ' for tier ' + next.tier : 'All tiers complete'}</small>
      <progress aria-label={title} value={value} max={next?.goal || value || 1} />
    </summary>
    <p>{description}</p>
    {tiers.map(r => {
      const earned = profile.earned.includes(r.id);
      const active = r.slot && profile.gear[r.slot] === r.item;
      return <div className="reward" key={r.id}>
        <div><b className={r.slot === 'shader' ? r.item : ''}>{r.name}</b>
          <small>Tier {r.tier} · Goal {r.goal.toLocaleString()}</small>
          {r.slot && <small>{r.item} · {r.slot === 'effect' ? 'clear effect' : r.slot}</small>}
        </div>
        {earned && r.slot ? <button className={'chip ' + (active ? 'on' : '')} aria-pressed={active}
          onClick={() => change({ toggle:r.id })}>{active ? 'Unequip' : 'Equip'}</button>
          : <small>{earned ? '✓ Earned' : 'Locked'}</small>}
      </div>;
    })}
  </details>;
}
