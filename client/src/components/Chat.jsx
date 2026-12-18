import React, { useEffect, useRef, useState } from 'react';

export default function Chat({ messages, onSend, you, mode, mobile = false, onClose }) {
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const [open, setOpen] = useState(true);
  const [unread, setUnread] = useState(0);
  const [xy, setXy] = useState(null);
  const logRef = useRef(null);
  const rootRef = useRef(null);
  const drag = useRef(null);
  const lastSeen = useRef(messages.length);

  const isGame = mode === 'game';

  useEffect(() => {
    if (!isGame || mobile || xy || !rootRef.current) return;
    const el = rootRef.current;
    const TASKBAR = 54;
    setXy({
      x: Math.max(0, window.innerWidth - el.offsetWidth - 16),
      y: Math.max(0, window.innerHeight - el.offsetHeight - TASKBAR - 8),
    });
  }, [isGame, mobile, xy, open]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, open]);

  useEffect(() => {
    if (isGame && !mobile && !open) {
      const added = messages.length - lastSeen.current;
      if (added > 0) setUnread((u) => u + added);
    } else {
      setUnread(0);
    }
    lastSeen.current = messages.length;
  }, [messages, open, isGame, mobile]);

  const submit = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setNotice('');
    try {
      const result = await onSend(t);
      if (result.ok) {
        setText(current => current === text ? '' : current);
        if (result.censored) setNotice('Sent with filtered words masked.');
      } else {
        setNotice(result.error);
      }
    } catch {
      setNotice('Could not confirm delivery. Check your connection.');
    } finally {
      setSending(false);
    }
  };

  const onPointerDown = (e) => {
    if (!isGame || mobile) return;
    const base = xy || { x: 0, y: 0 };
    drag.current = { pointerId: e.pointerId, dx: e.clientX - base.x, dy: e.clientY - base.y };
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

  const log = (
    <div className="chat-log" ref={logRef}>
      {messages.length === 0 ? (
        <div className="chat-empty">// room chat open</div>
      ) : (
        messages.map((m) =>
          m.system ? (
            <div key={m.id} className="chat-msg system">
              // {m.text}
            </div>
          ) : (
            <div
              key={m.id}
              className={`chat-msg ${m.senderId === you ? 'me' : ''} ${m.isBot ? 'bot-msg' : ''}`}
            >
              {m.isBot ? <span className="cpu-badge small">CPU</span> : null}
              <span className="chat-name">{m.name}:</span>
              <span className="chat-text">{m.text}</span>
            </div>
          )
        )
      )}
    </div>
  );

  const form = (
    <>
      {notice && <div className="mod-notice" role="status">{notice}</div>}
      <form className="chat-form" onSubmit={submit}>
        <span className="caret">&gt;</span>
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setNotice('');
          }}
          placeholder="no links or personal info"
          aria-label="Room message"
          maxLength={240}
          enterKeyHint="send"
        />
        <button type="submit" className="submit-inline" aria-label="Send message" disabled={sending}>
          ↵
        </button>
      </form>
    </>
  );

  if (!isGame) {
    return (
      <div className="chat docked">
        <div className="chat-head">room chat</div>
        {log}
        {form}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`hackwindow chat-window ${mobile ? 'mobile-sheet' : ''}`}
      style={
        mobile
          ? undefined
          : {
              left: xy ? xy.x : undefined,
              top: xy ? xy.y : undefined,
              right: xy ? undefined : 16,
              bottom: xy ? undefined : 60,
              zIndex: 6000,
            }
      }
    >
      <div
        className="windowbar"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span
          className="dot g"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => (mobile ? onClose?.() : setOpen((o) => !o))}
          title={mobile ? 'close' : open ? 'minimize' : 'open'}
          style={{ cursor: 'pointer' }}
        />
        <span className="dot y" />
        <span className="dot r" />
        <span className="wtitle">chat.log{!mobile && !open && unread ? ` (${unread})` : ''}</span>
        {mobile ? (
          <button
            type="button"
            className="chat-toggle sheet-close-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
            aria-label="Close chat"
          >
            ✕
          </button>
        ) : (
          <button
            type="button"
            className="chat-toggle"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? '–' : '+'}
          </button>
        )}
      </div>
      {mobile || open ? (
        <div className="windowbody chatbody">
          {log}
          {form}
        </div>
      ) : null}
    </div>
  );
}
