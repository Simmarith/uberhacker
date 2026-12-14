import React, { useEffect, useState } from 'react';

// Server sends only anonymized `senders: [{ id, name, email }]` (no answer leak).
// Clicking immediately submits to the server and highlights feedback.
export default function PhishHunter({ challenge, onAnswer }) {
  const senders = challenge.senders || [];
  const [wrongIds, setWrongIds] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setWrongIds(new Set());
    setBusy(false);
  }, [challenge.id]);

  const onClick = (sender) => {
    if (busy || wrongIds.has(sender.id)) return;
    setBusy(true);
    onAnswer(sender.email, () => {
      setWrongIds((prev) => new Set(prev).add(sender.id));
      setBusy(false);
    });
  };

  return (
    <div className="phish-hunter">
      <div className="mail-preview">
        <div className="mail-preview-top">
          <span>INBOX / SECURITY REVIEW</span>
          <span className="mail-unread">UNREAD</span>
        </div>
        <div className="mail-subject">{challenge.subject || 'Account security review'}</div>
        <p>Inspect the sender domains below and report the spoofed address.</p>
      </div>
      <div className={`phish-boxes ${senders.length >= 3 ? 'three' : ''}`}>
        {senders.map((s) => {
          const isWrong = wrongIds.has(s.id);
          return (
            <button
              key={s.id}
              className={`phish-sender ${!isWrong ? 'clickable' : 'wrong'}`}
              onClick={() => onClick(s)}
              disabled={isWrong}
              type="button"
            >
              <span className="phish-label">From</span>
              <span className="phish-display">{s.name}</span>
              <span className="phish-email">&lt;{s.email}&gt;</span>
            </button>
          );
        })}
      </div>
      {wrongIds.size > 0 && (
        <p className="phish-feedback wrong">Not that one — look closely at the domain spelling!</p>
      )}
    </div>
  );
}
