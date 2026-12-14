import React, { useEffect, useMemo, useRef, useState } from 'react';
import { playDialClick } from '../sound';

function decodeCaesar(text, shift) {
  const s = ((-shift % 26) + 26) % 26;
  return text.replace(/[A-Z]/g, (ch) => {
    const code = ch.charCodeAt(0) - 65;
    return String.fromCharCode(((code + s) % 26) + 65);
  });
}

// Interactive Caesar cipher decoder. Slide the ROT offset (or press ←/→)
// until the intercepted ciphertext snaps into readable English, then hit Decrypt.
export default function CipherCrack({ challenge, onAnswer }) {
  const ciphertext = challenge.ciphertext || '';
  const maxShift = challenge.maxShift || 25;
  const [shift, setShift] = useState(0);
  const rootRef = useRef(null);

  useEffect(() => {
    setShift(0);
    const active = document.activeElement;
    if (!active || active === document.body) {
      rootRef.current?.focus();
    }
  }, [challenge.id]);

  const decoded = useMemo(() => decodeCaesar(ciphertext, shift), [ciphertext, shift]);

  const changeShift = (next) => {
    const clamped = Math.max(0, Math.min(maxShift, next));
    if (clamped !== shift) {
      setShift(clamped);
      playDialClick(clamped);
    }
  };

  const submit = () => {
    if (shift === 0) return;
    onAnswer(decoded);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      changeShift(shift + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      changeShift(shift - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="cipher-crack" ref={rootRef} tabIndex={0} onKeyDown={onKeyDown}>
      <div className="cipher-screen">
        <div className="cipher-meta">
          <span>RAW: {ciphertext.slice(0, 14)}{ciphertext.length > 14 ? '…' : ''}</span>
          <span className="cipher-rot">ROT -{String(shift).padStart(2, '0')}</span>
        </div>
        <div className="cipher-output">{decoded}</div>
      </div>

      <div className="cipher-controls">
        <button
          type="button"
          className="pk-step"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => changeShift(shift - 1)}
        >
          −
        </button>
        <input
          type="range"
          className="cipher-range"
          min={0}
          max={maxShift}
          value={shift}
          onChange={(e) => changeShift(Number(e.target.value))}
          aria-label="Caesar shift offset"
        />
        <button
          type="button"
          className="pk-step"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => changeShift(shift + 1)}
        >
          +
        </button>
      </div>

      <button
        type="button"
        className="cipher-submit"
        disabled={shift === 0}
        onClick={submit}
      >
        ▸ decrypt payload
      </button>
    </div>
  );
}
