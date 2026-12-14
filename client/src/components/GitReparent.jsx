import React, { useEffect, useRef, useState } from 'react';

// A tiny commit chain (oldest first in `commits`). Drag HEAD onto the commit
// whose SHA starts with the target prefix (or double-click the target commit).
export default function GitReparent({ challenge, onAnswer }) {
  const commits = challenge.commits || [];
  const prefix = challenge.prefix || '';
  const plen = prefix.length;

  const [headIdx, setHeadIdx] = useState(commits.length - 1);
  const [drag, setDrag] = useState(null);
  const [hoverIdx, setHoverIdx] = useState(-1);
  const nodeRefs = useRef([]);

  useEffect(() => {
    setHeadIdx(commits.length - 1);
    setDrag(null);
    setHoverIdx(-1);
  }, [challenge.id, commits.length]);

  const hitTest = (x, y) =>
    nodeRefs.current.findIndex((el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });

  const startDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const move = (ev) => {
      setDrag({ x: ev.clientX, y: ev.clientY });
      setHoverIdx(hitTest(ev.clientX, ev.clientY));
    };
    const up = (ev) => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setDrag(null);
      setHoverIdx(-1);
      const hit = hitTest(ev.clientX, ev.clientY);
      if (hit >= 0) {
        setHeadIdx(hit);
        onAnswer(commits[hit].sha);
      }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    setDrag({ x: e.clientX, y: e.clientY });
  };

  const order = commits.map((_, i) => i).reverse();

  return (
    <div className="reparent">
      <div className="gr-graph">
        {order.map((i) => {
          const c = commits[i];
          const isHead = i === headIdx;
          const isHover = i === hoverIdx;
          return (
            <div
              key={c.sha}
              ref={(el) => (nodeRefs.current[i] = el)}
              className={`gr-row ${isHead ? 'head' : ''} ${drag ? 'live' : ''} ${isHover ? 'drop-hover' : ''}`}
              onDoubleClick={() => {
                setHeadIdx(i);
                onAnswer(c.sha);
              }}
            >
              <span className="gr-node" />
              <span className="gr-sha">
                <b className="gr-prefix">{c.sha.slice(0, plen)}</b>
                {c.sha.slice(plen)}
              </span>
              <span className="gr-msg">{c.message}</span>
              {isHead && !drag && (
                <span className="gr-head" onMouseDown={startDrag} title="drag onto target commit">
                  ⌖ HEAD
                </span>
              )}
            </div>
          );
        })}
      </div>

      {drag && (
        <span className="gr-head dragging" style={{ left: drag.x, top: drag.y }}>
          ⌖ HEAD
        </span>
      )}
    </div>
  );
}
