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
import { playWin, playWrong } from '../sound';
import { useIsCoarsePointer } from '../useIsMobile';

const NUMERIC_INPUT_TYPES = new Set(['xor', 'hexToDec', 'binToDec']);

export default function Practice({
  types,
  difficulties,
  defaultDifficulty,
  initialType,
  meta = {},
}) {
  const isTouch = useIsCoarsePointer();
  const [type, setType] = useState(initialType || types[0] || 'fastType');
  const [difficulty, setDifficulty] = useState(defaultDifficulty || 'normal');
  const [challenge, setChallenge] = useState(null);
  const [result, setResult] = useState(null); // { status: 'correct' | 'wrong', ms }
  const [streak, setStreak] = useState(0);
  const [value, setValue] = useState('');
  const [shake, setShake] = useState(false);
  const inputRef = useRef(null);
  const openedAtRef = useRef(Date.now());

  useEffect(() => {
    if (initialType && types.includes(initialType)) {
      setType(initialType);
    }
  }, [initialType, types]);

  const requestDemo = (t, d) => {
    socket.emit('demo', { type: t, difficulty: d }, (res) => {
      if (res && res.ok) {
        setChallenge(res.challenge);
        openedAtRef.current = Date.now();
        setResult(null);
        setValue('');
      }
    });
  };

  useEffect(() => {
    if (type) requestDemo(type, difficulty);
  }, [type, difficulty]);

  useEffect(() => {
    if (!isTouch && challenge && !result) inputRef.current?.focus();
  }, [challenge, result, isTouch]);

  const submit = (val, onWrong) => {
    if (result?.status === 'correct' || !String(val).trim()) return;
    socket.emit('demoAnswer', { value: val }, (res) => {
      if (res && res.result === 'correct') {
        const ms = Math.max(100, Date.now() - openedAtRef.current);
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        playWin(nextStreak);
        setResult({ status: 'correct', ms });
      } else {
        setStreak(0);
        playWrong();
        setResult({ status: 'wrong' });
        setShake(true);
        setTimeout(() => setShake(false), 380);
        onWrong && onWrong();
      }
    });
  };

  const onFormSubmit = (e) => {
    e.preventDefault();
    submit(value, () => setValue(''));
  };

  const special = challenge && challenge.type;
  const info = meta[type];

  return (
    <div className="practice">
      <div className="practice-head">
        <span className="wtitle">PRACTICE ARENA :: unscored warmup</span>
        {streak > 0 ? <span className="practice-streak">🔥 {streak} streak</span> : null}
      </div>

      <div className="practice-pickers">
        <div className="typegrid">
          {types.map((t) => (
            <button
              key={t}
              className={`chip ${type === t ? 'on' : ''}`}
              onClick={() => setType(t)}
              type="button"
            >
              {meta[t]?.icon ? <span className="chip-icon">{meta[t].icon}</span> : null}
              {typeLabel(t)}
            </button>
          ))}
        </div>
        <div className="practice-diff-row">
          <div className="typegrid">
            {difficulties.map((d) => (
              <button
                key={d}
                className={`chip ${difficulty === d ? 'on' : ''}`}
                onClick={() => setDifficulty(d)}
                type="button"
              >
                {d}
              </button>
            ))}
          </div>
          {info?.short ? <span className="practice-desc">{info.short}</span> : null}
        </div>
      </div>

      <div className={`practice-body ${shake ? 'shake' : ''}`}>
        {!challenge ? (
          <p className="hintline">// loading challenge…</p>
        ) : result?.status === 'correct' ? (
          <div className="result">
            <h2 className="good">✓ Breached in {(result.ms / 1000).toFixed(2)}s!</h2>
            <div className="practice-actions">
              <button
                className="chip on"
                type="button"
                autoFocus
                onClick={() => requestDemo(type, difficulty)}
              >
                ↻ next challenge
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="prompt">{challenge.prompt}</p>
            {special === 'fastType' ? (
              <FastType key={challenge.id} challenge={challenge} onAnswer={submit} autoFocus={!isTouch} />
            ) : special === 'cipherCrack' ? (
              <CipherCrack key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : special === 'hexMatrix' ? (
              <HexMatrix key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : special === 'portKnock' ? (
              <PortKnock key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : special === 'gitReparent' ? (
              <GitReparent key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : special === 'phishHunter' ? (
              <PhishHunter key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : special === 'packetSniffer' ? (
              <PacketSniffer key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : special === 'accessControl' ? (
              <AccessControl key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : special === 'hashHunt' ? (
              <HashHunt key={challenge.id} challenge={challenge} onAnswer={submit} />
            ) : (
              <form onSubmit={onFormSubmit}>
                <span className="caret">&gt;</span>
                <input
                  ref={inputRef}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="answer"
                  inputMode={NUMERIC_INPUT_TYPES.has(special) ? 'numeric' : 'text'}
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
            <div className="practice-actions">
              <button className="chip" type="button" onClick={() => requestDemo(type, difficulty)}>
                ↻ skip / new
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
