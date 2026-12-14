import React, { useRef, useCallback } from 'react';

export default function Slider({ min, max, step = 1, value: controlledValue, onChange, placeholder }) {
  const trackRef = useRef(null);

  const displayValue = (() => {
    if (controlledValue === '' || controlledValue == null) {
      return placeholder != null ? Number(placeholder) : Number(min);
    }
    return Number(controlledValue);
  })();

  const fraction = max === min ? 0 : (displayValue - min) / (max - min);
  const fillPercent = Math.max(0, Math.min(100, fraction * 100));

  const computeFromClientX = useCallback(
    (clientX) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const raw = (clientX - rect.left) / rect.width;
      const clamped = Math.max(0, Math.min(1, raw));
      const stepped = Math.round((min + clamped * (max - min)) / step) * step;
      const next = Math.max(min, Math.min(max, stepped));
      if (onChange) onChange({ target: { value: String(next) } });
    },
    [min, max, step, onChange]
  );

  const onPointerDown = useCallback(
    (e) => {
      e.preventDefault();
      computeFromClientX(e.clientX);
      const onMove = (ev) => computeFromClientX(ev.clientX);
      const onUp = () => {
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
      };
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    },
    [computeFromClientX]
  );

  return (
    <div className="slider-row">
      <div className="slider-track" ref={trackRef} onPointerDown={onPointerDown}>
        <div className="slider-fill" style={{ width: `${fillPercent}%` }} />
        <div className="slider-thumb" style={{ left: `${fillPercent}%` }} />
      </div>
      <input
        type="number"
        className="slider-input"
        min={min}
        max={max}
        value={controlledValue ?? ''}
        placeholder={placeholder}
        onChange={onChange}
      />
    </div>
  );
}
