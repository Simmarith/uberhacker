import React, { useEffect, useState } from 'react';

// Instant-submit choice hook: remembers eliminated wrong picks so you never
// waste a second clicking the same wrong card twice.
function useChoice(challengeId, onAnswer) {
  const [picked, setPicked] = useState(null);
  const [wrongIds, setWrongIds] = useState(() => new Set());

  useEffect(() => {
    setPicked(null);
    setWrongIds(new Set());
  }, [challengeId]);

  const choose = (id) => {
    if (picked || wrongIds.has(id)) return;
    setPicked(id);
    onAnswer(id, () => {
      setPicked(null);
      setWrongIds((prev) => new Set(prev).add(id));
    });
  };
  return [picked, wrongIds, choose];
}

export function PacketSniffer({ challenge, onAnswer }) {
  const [picked, wrongIds, choose] = useChoice(challenge.id, onAnswer);
  return (
    <div className="packet-sniffer" role="list" aria-label="Captured packets">
      <div className="packet-head">
        <span>FLOW</span>
        <span>PROTO</span>
        <span>PAYLOAD</span>
      </div>
      {challenge.packets.map((packet) => (
        <button
          className={`packet-row ${picked === packet.id ? 'picked' : ''} ${wrongIds.has(packet.id) ? 'eliminated' : ''}`}
          key={packet.id}
          onClick={() => choose(packet.id)}
          disabled={wrongIds.has(packet.id)}
          type="button"
        >
          <span className="packet-flow">
            {packet.src} <b>›</b> {packet.dst}
          </span>
          <span className="packet-protocol">{packet.protocol}</span>
          <span className="packet-detail">{packet.detail}</span>
        </button>
      ))}
    </div>
  );
}

export function AccessControl({ challenge, onAnswer }) {
  const [picked, wrongIds, choose] = useChoice(challenge.id, onAnswer);
  return (
    <div className="access-control">
      {challenge.options.map((option) => (
        <button
          className={`policy-card ${picked === option.id ? 'picked' : ''} ${wrongIds.has(option.id) ? 'eliminated' : ''}`}
          key={option.id}
          onClick={() => choose(option.id)}
          disabled={wrongIds.has(option.id)}
          type="button"
        >
          <span className="policy-title">{option.title}</span>
          <span>
            <i>scope</i> {option.scope}
          </span>
          <span>
            <i>access</i> {option.access}
          </span>
        </button>
      ))}
    </div>
  );
}

export function HashHunt({ challenge, onAnswer }) {
  const [picked, wrongIds, choose] = useChoice(challenge.id, onAnswer);
  return (
    <div className="hash-hunt">
      <div className="hash-target">
        expected prefix <b>{challenge.prefix}</b>
      </div>
      {challenge.options.map((option) => (
        <button
          className={`hash-option ${picked === option.id ? 'picked' : ''} ${wrongIds.has(option.id) ? 'eliminated' : ''}`}
          key={option.id}
          onClick={() => choose(option.id)}
          disabled={wrongIds.has(option.id)}
          type="button"
        >
          <span className="hash-mark">SHA-256</span>
          <code>{option.digest}</code>
        </button>
      ))}
    </div>
  );
}
