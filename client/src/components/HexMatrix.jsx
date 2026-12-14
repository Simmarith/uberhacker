import React, { useEffect, useState } from 'react';
import { playStepHit } from '../sound';

// Cyberdeck hex memory breach: locate and click the target byte sequence in order.
export default function HexMatrix({ challenge, onAnswer }) {
  const grid = challenge.grid || [];
  const size = challenge.size || 4;
  const sequence = challenge.sequence || [];
  const [picked, setPicked] = useState([]);

  useEffect(() => {
    setPicked([]);
  }, [challenge.id]);

  const done = picked.length;
  const pickedSet = new Set(picked);

  const clickCell = (byte) => {
    if (pickedSet.has(byte)) return;
    const expected = sequence[done];
    if (byte === expected) {
      const next = [...picked, byte];
      setPicked(next);
      playStepHit(next.length);
      if (next.length >= sequence.length) {
        onAnswer(next.join('-'), () => setPicked([]));
      }
    } else {
      // Wrong byte: report to server immediately so window shakes + stats track miss
      onAnswer(`${[...picked, byte].join('-')}`, () => setPicked([]));
    }
  };

  return (
    <div className="hexmatrix">
      <div className="hm-seq">
        {sequence.map((b, i) => (
          <span
            key={i}
            className={`hm-target ${i < done ? 'hit' : ''} ${i === done ? 'next' : ''}`}
          >
            {b}
          </span>
        ))}
      </div>

      <div
        className="hm-grid"
        style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}
      >
        {grid.map((byte, idx) => {
          const isHit = pickedSet.has(byte);
          return (
            <button
              key={idx}
              type="button"
              className={`hm-cell ${isHit ? 'hit' : ''}`}
              onClick={() => clickCell(byte)}
            >
              {byte}
            </button>
          );
        })}
      </div>
    </div>
  );
}
