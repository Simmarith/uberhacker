import React, { useEffect, useRef, useState } from 'react';
import { playTick } from '../sound';

// Live character-by-character terminal typing challenge.
// Highlights matched characters in bright green, mismatches in red, and
// auto-submits as soon as the entire phrase matches cleanly (or on Enter).
export default function FastType({ challenge, onAnswer, autoFocus = true }) {
  const target = challenge.phrase || challenge.prompt.replace(/^Type this as fast as you can:\s*/i, '');
  const [typed, setTyped] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    setTyped('');
  }, [challenge.id]);

  useEffect(() => {
    if (!autoFocus || !inputRef.current) return;
    const active = document.activeElement;
    if (active && active !== inputRef.current && active !== document.body) return;
    inputRef.current.focus();
  }, [challenge.id, autoFocus]);

  const onChange = (e) => {
    const next = e.target.value;
    if (next.length > typed.length) playTick();
    setTyped(next);
    // Snappy auto-submit once exact target is typed cleanly!
    if (next.toLowerCase() === target.toLowerCase()) {
      onAnswer(next, () => setTyped(''));
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    if (!typed.trim()) return;
    onAnswer(typed, () => setTyped(''));
  };

  let matchedCount = 0;
  for (let i = 0; i < typed.length && i < target.length; i++) {
    if (typed[i].toLowerCase() === target[i].toLowerCase()) matchedCount++;
    else break;
  }
  const progress = target.length ? Math.round((matchedCount / target.length) * 100) : 0;

  return (
    <div className="fasttype" onClick={() => inputRef.current?.focus()}>
      <div className="ft-display" aria-label={target}>
        {target.split('').map((ch, i) => {
          let cls = 'ft-char';
          if (i < typed.length) {
            cls += typed[i].toLowerCase() === ch.toLowerCase() ? ' ok' : ' err';
          } else if (i === typed.length) {
            cls += ' cursor';
          }
          return (
            <span key={i} className={cls}>
              {ch === ' ' ? '\u00A0' : ch}
            </span>
          );
        })}
      </div>

      <div className="ft-bar">
        <div className="ft-bar-fill" style={{ width: `${progress}%` }} />
      </div>

      <form onSubmit={onSubmit}>
        <span className="caret">&gt;</span>
        <input
          ref={inputRef}
          value={typed}
          onChange={onChange}
          placeholder="type sequence…"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
        />
        <button type="submit" className="submit-inline" aria-label="Submit answer">
          ↵
        </button>
      </form>
    </div>
  );
}
