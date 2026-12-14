import React, { useEffect, useRef, useState } from 'react';

const KEYS = [
  ['C', '←', '%', '/'],
  ['7', '8', '9', '*'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['0', '.', '='],
];

const GRID = [
  ['C', '←', '%', '/'],
  ['7', '8', '9', '*'],
  ['4', '5', '6', '-'],
  ['1', '2', '3', '+'],
  ['0', '0', '.', '='],
];

function compute(expr) {
  const tokens = expr.match(/(\d+\.?\d*|[+\-*/%])/g);
  if (!tokens || !tokens.length) return '';
  const nums = [];
  const ops = [];
  const prec = (o) => (o === '+' || o === '-' ? 1 : 2);
  const apply = () => {
    const b = nums.pop();
    const a = nums.pop();
    const op = ops.pop();
    if (op === '+') nums.push(a + b);
    else if (op === '-') nums.push(a - b);
    else if (op === '*') nums.push(a * b);
    else if (op === '/') nums.push(b === 0 ? NaN : a / b);
    else if (op === '%') nums.push(a % b);
  };
  for (const t of tokens) {
    if (/[+\-*/%]/.test(t)) {
      while (ops.length && prec(ops[ops.length - 1]) >= prec(t)) apply();
      ops.push(t);
    } else {
      nums.push(parseFloat(t));
    }
  }
  while (ops.length) apply();
  const r = nums[0];
  if (!isFinite(r) || isNaN(r)) return 'ERR';
  return String(Math.round(r * 1e10) / 1e10);
}

// Cyberdeck calc.exe: supports standard arithmetic AND Programmer mode
// (instant DEC / HEX / BIN conversion + bitwise XOR / AND / OR).
export default function Calculator({ onClose, mobile = false }) {
  const [tab, setTab] = useState('prog'); // 'prog' | 'std'
  const [expr, setExpr] = useState('');
  const [xy, setXy] = useState(() => ({
    x: 18,
    y: Math.max(60, (typeof window !== 'undefined' ? window.innerHeight : 700) - 360),
  }));
  const [focused, setFocused] = useState(false);
  const [mode, setMode] = useState('select');
  const [sel, setSel] = useState({ r: 1, c: 0 });
  const drag = useRef(null);
  const winRef = useRef(null);

  // Programmer mode state
  const [baseIn, setBaseIn] = useState('dec'); // 'dec' | 'hex' | 'bin'
  const [rawVal, setRawVal] = useState('');
  const [bitA, setBitA] = useState('');
  const [bitOp, setBitOp] = useState('XOR');
  const [bitB, setBitB] = useState('');

  const parsedNum = (() => {
    const clean = rawVal.trim().replace(/^0x/i, '').replace(/\s+/g, '');
    if (!clean) return null;
    const radix = baseIn === 'hex' ? 16 : baseIn === 'bin' ? 2 : 10;
    const valid =
      radix === 16 ? /^[0-9a-f]+$/i : radix === 2 ? /^[01]+$/ : /^[0-9]+$/;
    if (!valid.test(clean)) return NaN;
    return parseInt(clean, radix);
  })();

  const bitwiseResult = (() => {
    const a = parseInt(bitA, 10);
    const b = parseInt(bitB, 10);
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    if (bitOp === 'XOR') return (a ^ b) >>> 0;
    if (bitOp === 'AND') return (a & b) >>> 0;
    return (a | b) >>> 0;
  })();

  useEffect(() => {
    if (tab === 'std') winRef.current?.focus();
  }, [tab]);

  const press = (k) => {
    if (k === 'C') return setExpr('');
    if (k === '←') return setExpr((e) => e.slice(0, -1));
    if (k === '=') return setExpr((e) => compute(e));
    setExpr((e) => (e === 'ERR' ? k : e + k));
  };

  const findCell = (k) => {
    for (let r = 0; r < GRID.length; r++) {
      const c = GRID[r].indexOf(k);
      if (c !== -1) return { r, c };
    }
    return null;
  };

  const clickKey = (k) => {
    const found = findCell(k);
    if (found) setSel(found);
    setMode('select');
    press(k);
    winRef.current?.focus();
  };

  const move = (s, dir) => {
    let { r, c } = s;
    if (dir === 'ArrowUp') r = Math.max(0, r - 1);
    else if (dir === 'ArrowDown') r = Math.min(GRID.length - 1, r + 1);
    else if (dir === 'ArrowLeft') c = Math.max(0, c - 1);
    else if (dir === 'ArrowRight') c = Math.min(GRID[0].length - 1, c + 1);
    return { r, c };
  };

  const onKeyDown = (e) => {
    if (tab !== 'std') return;
    const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault();
      setMode('select');
      setSel((s) => move(s, k));
      return;
    }
    if (k === 'Enter') {
      e.preventDefault();
      if (mode === 'select') return press(GRID[sel.r][sel.c]);
      return press('=');
    }
    if (k === '=') {
      e.preventDefault();
      return press('=');
    }
    if (k === 'Backspace') {
      e.preventDefault();
      setMode('keyboard');
      return press('←');
    }
    if (k === 'Escape') {
      e.preventDefault();
      return winRef.current?.blur();
    }
    if (k === 'c' || k === 'C' || k === 'Delete') {
      e.preventDefault();
      setMode('keyboard');
      return press('C');
    }
    if (/^[0-9]$/.test(k) || '+-*/%.'.includes(k)) {
      e.preventDefault();
      setMode('keyboard');
      return press(k);
    }
  };

  const onPointerDown = (e) => {
    if (mobile) return;
    drag.current = { pointerId: e.pointerId, dx: e.clientX - xy.x, dy: e.clientY - xy.y };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };
  const onPointerMove = (e) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return;
    setXy({
      x: Math.max(0, e.clientX - drag.current.dx),
      y: Math.max(0, e.clientY - drag.current.dy),
    });
  };
  const onPointerUp = (e) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return;
    drag.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  const selKey = GRID[sel.r][sel.c];
  const showSel = tab === 'std' && focused && mode === 'select';

  return (
    <div
      ref={winRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      className={`hackwindow calc ${tab === 'prog' ? 'prog' : ''} ${focused ? 'focused' : ''} ${mobile ? 'mobile-sheet' : ''}`}
      style={mobile ? undefined : { left: xy.x, top: xy.y, zIndex: 5000 }}
    >
      <div
        className="windowbar"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span className="dot r" onPointerDown={(e) => e.stopPropagation()} onClick={onClose} title="close" />
        <span className="dot y" />
        <span className="dot g" />
        <span className="wtitle">calc.exe</span>
        <span className="calc-tabs" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`calc-tab ${tab === 'prog' ? 'on' : ''}`}
            onClick={() => setTab('prog')}
          >
            PROG
          </button>
          <button
            type="button"
            className={`calc-tab ${tab === 'std' ? 'on' : ''}`}
            onClick={() => setTab('std')}
          >
            STD
          </button>
          {mobile ? (
            <button
              type="button"
              className="calc-tab sheet-close-btn"
              onClick={onClose}
              aria-label="Close calculator"
            >
              ✕
            </button>
          ) : null}
        </span>
      </div>

      {tab === 'prog' ? (
        <div className="windowbody calcbody calc-prog">
          <div className="cp-section-label">BASE CONVERTER</div>
          <div className="cp-base-row">
            {['dec', 'hex', 'bin'].map((b) => (
              <button
                key={b}
                type="button"
                className={`cp-base-btn ${baseIn === b ? 'on' : ''}`}
                onClick={() => {
                  setBaseIn(b);
                  setRawVal('');
                }}
              >
                {b.toUpperCase()}
              </button>
            ))}
            <input
              className="cp-input"
              value={rawVal}
              onChange={(e) => setRawVal(e.target.value)}
              placeholder={baseIn === 'hex' ? 'FF' : baseIn === 'bin' ? '10110' : '255'}
              inputMode={baseIn === 'hex' ? 'text' : 'numeric'}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </div>
          <div className="cp-readouts">
            <div>
              <span>DEC</span>
              <code>{parsedNum === null ? '—' : Number.isNaN(parsedNum) ? 'ERR' : parsedNum}</code>
            </div>
            <div>
              <span>HEX</span>
              <code>
                {parsedNum === null ? '—' : Number.isNaN(parsedNum) ? 'ERR' : parsedNum.toString(16).toUpperCase()}
              </code>
            </div>
            <div>
              <span>BIN</span>
              <code>{parsedNum === null ? '—' : Number.isNaN(parsedNum) ? 'ERR' : parsedNum.toString(2)}</code>
            </div>
          </div>

          <div className="cp-section-label">BITWISE</div>
          <div className="cp-bit-row">
            <input
              className="cp-bit-in"
              type="number"
              inputMode="numeric"
              value={bitA}
              onChange={(e) => setBitA(e.target.value)}
              placeholder="A"
            />
            <button
              type="button"
              className="cp-op-btn"
              onClick={() => setBitOp((o) => (o === 'XOR' ? 'AND' : o === 'AND' ? 'OR' : 'XOR'))}
              title="click to cycle XOR / AND / OR"
            >
              {bitOp}
            </button>
            <input
              className="cp-bit-in"
              type="number"
              inputMode="numeric"
              value={bitB}
              onChange={(e) => setBitB(e.target.value)}
              placeholder="B"
            />
          </div>
          <div className="cp-bit-out">
            <span>RESULT</span>
            <code>{bitwiseResult === null ? '—' : bitwiseResult}</code>
          </div>
        </div>
      ) : (
        <div className="windowbody calcbody">
          <div className="calc-display">{expr || '0'}</div>
          <div className="calc-keys">
            {KEYS.flat().map((k) => (
              <button
                key={k}
                tabIndex={-1}
                className={`calc-key ${k === '0' ? 'wide' : ''} ${/[+\-*/%=]/.test(k) ? 'op' : ''} ${
                  showSel && k === selKey ? 'selected' : ''
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => clickKey(k)}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
