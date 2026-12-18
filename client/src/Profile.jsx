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
    let previous, timer, imports = 0;
    function receive(data) {
      const { profile, token, rewards, error } = data;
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
      setSave({ ...data, imports });
      if (message) {
        setNotice(message);
        clearTimeout(timer);
        timer = setTimeout(() => setNotice(''), 4000);
      }
    }
    function round(r) {
      if (r.winnerId === socket.id && previous?.gear.effect)
        setBurst({ id: r.challengeId, effect: previous.gear.effect });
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
    {burst && <div aria-hidden key={burst.id} className={'burst ' + burst.effect} onAnimationEnd={() => setBurst(null)} />}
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
      {rewards.map(r => {
        const earned = p.earned.includes(r.id);
        const active = p.gear[r.slot] === r.item;
        return <div className="reward" key={r.id}>
          <div><b className={r.slot === 'shader' ? r.item : ''}>{r.name}</b>
            <small>{r.item} · {r.slot === 'effect' ? 'clear effect' : r.slot}</small></div>
          {earned ? <button className={'chip ' + (active ? 'on' : '')} aria-pressed={active}
            onClick={() => change({ toggle:r.id })}>{active ? 'Unequip' : 'Equip'}</button>
            : <small>{p[r.stat]}/{r.goal} {r.stat}</small>}
        </div>;
      })}
      <p><a download="uberhacker.jwt" href={'data:text/plain,' + token}>↓ Export save</a></p>
      {home ? <label>Import save <input type="file" onChange={restore} /></label> : <small>Import from the home screen.</small>}
      <p role="status">{error || save.error}</p>
    </dialog>
  </>;
}
