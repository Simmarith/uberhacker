import React, { useEffect, useRef, useState } from 'react';
import { socket } from '../socket';
import { typeLabel } from './Scoreboard.jsx';
import FastType from './FastType.jsx';
import CipherCrack from './CipherCrack.jsx';
import HexMatrix from './HexMatrix.jsx';
import PortKnock from './PortKnock.jsx';
import GitReparent from './GitReparent.jsx';
import PhishHunter from './PhishHunter.jsx';
import { AccessControl, HashHunt, PacketSniffer } from './ChoiceGames.jsx';
import { playWrong } from '../sound';

const NUMERIC_INPUT_TYPES = new Set(['xor', 'hexToDec', 'binToDec']);

export default function Window({ win, onFocus, mobile = false }) {
  const { id, challenge, pos, z, solved } = win;
  const [value, setValue] = useState('');
  const [shake, setShake] = useState(false);
  const [xy, setXy] = useState(pos);
  const [elapsed, setElapsed] = useState(0);
  const inputRef = useRef(null);
  const rootRef = useRef(null);
  const drag = useRef(null);
  const openedAtRef = useRef(challenge.startedAt || Date.now());

  // Sync position when parent explicitly arranges/tiles windows
  useEffect(() => {
    setXy(pos);
  }, [pos.x, pos.y, pos.arranged]);

  // Nudge back inside viewport if any edge clips off-screen (desktop floating mode)
  useEffect(() => {
    if (mobile) return;
    const el = rootRef.current;
    if (!el) return;
    const TASKBAR = 52;
    const maxX = Math.max(0, window.innerWidth - el.offsetWidth - 8);
    const maxY = Math.max(0, window.innerHeight - el.offsetHeight - TASKBAR);
    setXy((p) => {
      const x = Math.min(Math.max(8, p.x), maxX);
      const y = Math.min(Math.max(8, p.y), maxY);
      return x === p.x && y === p.y ? p : { ...p, x, y };
    });
  }, [pos.arranged, mobile]);

  // Subtle live elapsed timer in titlebar
  useEffect(() => {
    if (solved) return;
    const t = setInterval(() => {
      setElapsed((Date.now() - openedAtRef.current) / 1000);
    }, 100);
    return () => clearInterval(t);
  }, [solved]);

  useEffect(() => {
    if (mobile || solved || !inputRef.current) return;
    const active = document.activeElement;
    if (active && active !== inputRef.current && active !== document.body) return;
    inputRef.current.focus();
  }, [solved, mobile]);

  const sendAnswer = (val, onWrong) => {
    if (solved || !String(val).trim()) return;
    socket.emit('answer', { challengeId: id, value: val }, (res) => {
      if (res && res.result === 'wrong') {
        playWrong();
        setShake(true);
        setTimeout(() => setShake(false), 380);
        onWrong && onWrong();
      }
    });
  };

  const submit = (e) => {
    e.preventDefault();
    sendAnswer(value, () => setValue(''));
  };

  const onPointerDown = (e) => {
    if (mobile) return;
    onFocus(id);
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

  const inputMode = NUMERIC_INPUT_TYPES.has(challenge.type) ? 'numeric' : 'text';

  return (
    <div
      ref={rootRef}
      data-challenge-id={id}
      className={`hackwindow ${mobile ? 'mobile-win' : ''} ${shake ? 'shake' : ''} ${solved ? (solved.youWon ? 'solved solved-you' : 'solved') : ''}`}
      style={mobile ? undefined : { left: xy.x, top: xy.y, zIndex: z }}
      onPointerDown={mobile ? undefined : () => onFocus(id)}
    >
      <div
        className="windowbar"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span className="dot r" />
        <span className="dot y" />
        <span className="dot g" />
        <span className="wtitle">{typeLabel(challenge.type)}</span>
        {challenge.difficulty ? (
          <span className={`wdiff diff-${challenge.difficulty}`}>{challenge.difficulty}</span>
        ) : null}
        {!solved ? <span className="wtimer">{elapsed.toFixed(1)}s</span> : null}
      </div>

      {solved ? (
        <div className="windowbody result">
          <h2 className={solved.youWon ? 'good' : 'bad'}>
            {solved.youWon ? '✓ BREACHED!' : `${solved.winnerName} cracked it`}
          </h2>
          <div className="result-meta">
            {solved.solveMs ? <span className="result-pill">{(solved.solveMs / 1000).toFixed(2)}s</span> : null}
            {solved.streak >= 2 ? <span className="result-pill streak">🔥 {solved.streak}x streak</span> : null}
          </div>
          <p>
            answer: <code>{solved.answer}</code>
          </p>
        </div>
      ) : (
        <div className="windowbody">
          <p className="prompt">{challenge.prompt}</p>
          {challenge.type === 'fastType' ? (
            <FastType challenge={challenge} onAnswer={sendAnswer} autoFocus={!mobile} />
          ) : challenge.type === 'cipherCrack' ? (
            <CipherCrack challenge={challenge} onAnswer={sendAnswer} />
          ) : challenge.type === 'hexMatrix' ? (
            <HexMatrix challenge={challenge} onAnswer={sendAnswer} />
          ) : challenge.type === 'portKnock' ? (
            <PortKnock challenge={challenge} onAnswer={sendAnswer} />
          ) : challenge.type === 'gitReparent' ? (
            <GitReparent challenge={challenge} onAnswer={sendAnswer} />
          ) : challenge.type === 'phishHunter' ? (
            <PhishHunter challenge={challenge} onAnswer={sendAnswer} />
          ) : challenge.type === 'packetSniffer' ? (
            <PacketSniffer challenge={challenge} onAnswer={sendAnswer} />
          ) : challenge.type === 'accessControl' ? (
            <AccessControl challenge={challenge} onAnswer={sendAnswer} />
          ) : challenge.type === 'hashHunt' ? (
            <HashHunt challenge={challenge} onAnswer={sendAnswer} />
          ) : (
            <form onSubmit={submit}>
              <span className="caret">&gt;</span>
              <input
                ref={inputRef}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="answer"
                inputMode={inputMode}
                enterKeyHint="send"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              <button type="submit" className="submit-inline" aria-label="Submit answer">
                ↵
              </button>
            </form>
          )}
          <p className="hintline">// {challenge.hint}</p>
        </div>
      )}
    </div>
  );
}
