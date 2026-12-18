import React, { useEffect, useState } from 'react';
import { socket } from '../socket';
import { useIsCoarsePointer } from '../useIsMobile';
import ChallengeInput from './ChallengeInput.jsx';
import { typeLabel } from './Scoreboard.jsx';

const guidance = {
  hexToDec: 'Multiply each digit by its place value. For example, 2F is 2 × 16 + 15 = 47.',
  decToHex: 'Divide by 16 and read the remainders from last to first. For example, 47 gives 2 and 15, so enter 2F.',
  binToDec: 'Add the place values where the bit is 1. For example, 10110 is 16 + 4 + 2 = 22.',
  xor: 'Write both numbers in binary and align them on the right. Keep a 1 only where the bits differ. For example, 0101 XOR 0011 is 0110, so enter 6.',
  getNet: 'Keep the first CIDR bits of the IP and set the rest to 0. For example, 192.168.1.42/24 gives 192.168.1.0.',
  broadcast: 'Keep the first CIDR bits of the IP and set the rest to 1. For example, 192.168.1.42/24 gives 192.168.1.255.',
};

function TutorialChallenge({ step, meta }) {
  const { challenge, index, total, skipAfterMs } = step;
  const [canSkip, setCanSkip] = useState(false);
  const [feedback, setFeedback] = useState('');
  const isTouch = useIsCoarsePointer();
  const info = meta[challenge.gameType];
  const example = guidance[challenge.type];

  useEffect(() => {
    const timer = setTimeout(() => setCanSkip(true), skipAfterMs);
    return () => clearTimeout(timer);
  }, [skipAfterMs]);

  const send = (data, onWrong) => {
    socket.timeout(5000).emit('tutorialAnswer', { challengeId: challenge.id, ...data }, (error, res) => {
      if (error || res?.result === 'throttled') {
        setFeedback('Try again.');
      } else if (res?.result === 'wrong') {
        setFeedback('Incorrect. Try again.');
        onWrong?.();
      } else if (res?.result === 'tooEarly') {
        setFeedback('Skip is available after five seconds.');
      }
    });
  };

  return (
    <div className="tutorial-grid">
      <header className="tutorial-heading">
        <p>Challenge {index + 1} of {total}</p>
        <h1>{info?.label || typeLabel(challenge.gameType)}</h1>
      </header>
      <section className="tutorial-challenge practice-body" aria-label="Challenge">
        <p className="prompt">{challenge.prompt}</p>
        <ChallengeInput
          challenge={challenge}
          autoFocus={!isTouch}
          submit={(value, onWrong) => {
            if (String(value).trim()) send({ value }, onWrong);
          }}
        />
      </section>
      <aside className="tutorial-guidance">
        <h2>{example ? 'Worked example' : 'How to solve it'}</h2>
        <p>{example || challenge.hint}</p>
      </aside>
      <aside className="tutorial-goal">
        <h2>Goal</h2>
        <p>{info?.short || challenge.prompt}</p>
        {example && !challenge.hint.includes('calc.exe') && <p>{challenge.hint}</p>}
      </aside>
      <footer className="tutorial-actions">
        <p role="status">{feedback}</p>
        {canSkip && <button className="chip" type="button" onClick={() => send({ skip: true })}>Skip challenge</button>}
      </footer>
    </div>
  );
}

export default function Tutorial({ step, meta, isHost, onLeave }) {
  return (
    <main className="tutorial">
      <nav className="tutorial-toolbar" aria-label="Tutorial controls">
        <span>Lobby tutorial</span>
        {isHost ? (
          <button className="chip" type="button" onClick={() => socket.emit('stop')}>End tutorial</button>
        ) : (
          <button className="chip" type="button" onClick={onLeave}>Leave lobby</button>
        )}
      </nav>
      {step?.challenge ? (
        <TutorialChallenge key={step.challenge.id} step={step} meta={meta} />
      ) : (
        <div className="tutorial-wait" role="status">
          {step ? 'You finished the tutorial. Waiting for the other players…' : 'Loading tutorial…'}
        </div>
      )}
    </main>
  );
}
