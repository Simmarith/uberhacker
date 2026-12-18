import React, { useEffect, useRef, useState } from 'react';
import FastType from './FastType.jsx';
import CipherCrack from './CipherCrack.jsx';
import HexMatrix from './HexMatrix.jsx';
import PortKnock from './PortKnock.jsx';
import GitReparent from './GitReparent.jsx';
import PhishHunter from './PhishHunter.jsx';
import { AccessControl, HashHunt, PacketSniffer } from './ChoiceGames.jsx';

const NUMERIC_INPUT_TYPES = new Set(['xor', 'hexToDec', 'binToDec']);

export default function ChallengeInput({ challenge, submit, autoFocus }) {
  const [value, setValue] = useState('');
  const inputRef = useRef(null);
  const special = challenge.type;

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const onFormSubmit = (event) => {
    event.preventDefault();
    submit(value, () => setValue(''));
  };

  return (
    <>
      {special === 'fastType' ? (
        <FastType key={challenge.id} challenge={challenge} onAnswer={submit} autoFocus={autoFocus} />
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
    </>
  );
}
