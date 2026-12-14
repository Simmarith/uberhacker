import React, { useEffect, useRef, useState } from 'react';
import { playDialClick, playStepHit } from '../sound';

const SLOTS = 10000;
const PER_TURN = 100;

export default function PortKnock({ challenge, onAnswer }) {
  const targets = challenge.ports || [];
  const offset = challenge.knockOffset ?? PER_TURN;
  const [value, setValue] = useState(0);
  const [knocked, setKnocked] = useState([]);
  const rootRef = useRef(null);
  const dialRef = useRef(null);
  const dragging = useRef(false);
  const lastAng = useRef(0);
  const acc = useRef(0);
  const lastSoundVal = useRef(0);

  useEffect(() => {
    setKnocked([]);
    const active = document.activeElement;
    if (!active || active === document.body) {
      rootRef.current?.focus();
    }
  }, [challenge.id]);

  const done = knocked.length;
  useEffect(() => {
    const t = targets[done];
    if (t == null) return;
    const start = (t - offset + SLOTS) % SLOTS;
    acc.current = start;
    lastSoundVal.current = start;
    setValue(start);
  }, [done, challenge.id]);

  const pointerAngle = (e) => {
    const el = dialRef.current;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    return ((Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90 + 360) % 360;
  };

  const onPointerMove = (e) => {
    if (!dragging.current) return;
    const ang = pointerAngle(e);
    let delta = ang - lastAng.current;
    if (delta > 180) delta -= 360;
    else if (delta < -180) delta += 360;
    lastAng.current = ang;
    acc.current = (acc.current + (delta / 360) * PER_TURN + SLOTS) % SLOTS;
    const rounded = Math.round(acc.current) % SLOTS;
    if (Math.abs(rounded - lastSoundVal.current) >= 4) {
      playDialClick(rounded);
      lastSoundVal.current = rounded;
    }
    setValue(rounded);
  };
  const onPointerUp = (e) => {
    dragging.current = false;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };
  const onPointerDown = (e) => {
    e.preventDefault();
    rootRef.current?.focus();
    dragging.current = true;
    lastAng.current = pointerAngle(e);
    acc.current = value;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  const nudge = (d) =>
    setValue((v) => {
      const next = (v + d + SLOTS) % SLOTS;
      acc.current = next;
      playDialClick(next);
      return next;
    });

  const onWheel = (e) => {
    e.preventDefault();
    nudge(e.deltaY > 0 ? -1 : 1);
  };

  const knock = () => {
    const next = [...knocked, value];
    setKnocked(next);
    if (value === targets[done]) {
      playStepHit(next.length);
    }
    if (next.length >= targets.length) {
      onAnswer(next.join('-'), () => setKnocked([]));
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      nudge(e.shiftKey ? 10 : 1);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      nudge(e.shiftKey ? -10 : -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      knock();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      setKnocked((k) => k.slice(0, -1));
    }
  };

  const angle = ((value % PER_TURN) / PER_TURN) * 360;
  const currentTarget = targets[done];
  const isLocked = currentTarget != null && value === currentTarget;

  return (
    <div className="portknock" ref={rootRef} tabIndex={0} onKeyDown={onKeyDown}>
      <div className="pk-targets">
        {targets.map((p, i) => (
          <span
            key={i}
            className={`pk-target ${i < done ? 'hit' : ''} ${i === done ? 'next' : ''}`}
          >
            {p}
          </span>
        ))}
      </div>

      <div
        className={`pk-dial ${isLocked ? 'locked' : ''}`}
        ref={dialRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="pk-tick" style={{ transform: `rotate(${i * 30}deg)` }} />
        ))}
        <span className="pk-pointer" style={{ transform: `rotate(${angle}deg)` }} />
        <span className="pk-readout">{value}</span>
      </div>

      <div className="pk-controls">
        <button type="button" className="pk-step" onMouseDown={(e) => e.preventDefault()} onClick={() => nudge(-10)}>
          −10
        </button>
        <button type="button" className="pk-step" onMouseDown={(e) => e.preventDefault()} onClick={() => nudge(-1)}>
          −
        </button>
        <button type="button" className={`pk-knock op ${isLocked ? 'ready' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={knock}>
          ▸ knock
        </button>
        <button type="button" className="pk-step" onMouseDown={(e) => e.preventDefault()} onClick={() => nudge(1)}>
          +
        </button>
        <button type="button" className="pk-step" onMouseDown={(e) => e.preventDefault()} onClick={() => nudge(10)}>
          +10
        </button>
      </div>

      <div className="pk-meta">
        <span>
          port {Math.min(done + 1, targets.length)} / {targets.length}
        </span>
        <button type="button" className="pk-reset" onClick={() => setKnocked([])} disabled={!done}>
          reset
        </button>
      </div>
    </div>
  );
}
