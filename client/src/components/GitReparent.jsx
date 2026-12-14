import React, { useEffect, useRef, useState } from 'react';
import { useIsCoarsePointer } from '../useIsMobile';

// A tiny commit chain (oldest first in `commits`). Drag HEAD onto the commit
// whose SHA starts with the target prefix (or double-click on desktop / tap on touch).
export default function GitReparent({ challenge, onAnswer }) {
  const commits = challenge.commits || [];
  const prefix = challenge.prefix || '';
  const plen = prefix.length;
  const isTouch = useIsCoarsePointer();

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
    const pointerId = e.pointerId;
    const move = (ev) => {
      if (ev.pointerId !== pointerId) return;
      setDrag({ x: ev.clientX, y: ev.clientY });
      setHoverIdx(hitTest(ev.clientX, ev.clientY));
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    const cancel = (ev) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      setDrag(null);
      setHoverIdx(-1);
    };
    const up = (ev) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      setDrag(null);
      setHoverIdx(-1);
      const hit = hitTest(ev.clientX, ev.clientY);
      if (hit >= 0) {
        setHeadIdx(hit);
        onAnswer(commits[hit].sha);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    setDrag({ x: e.clientX, y: e.clientY });
  };

  const selectCommit = (i) => {
    setHeadIdx(i);
    onAnswer(commits[i].sha);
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
              className={`gr-row ${isHead ? 'head' : ''} ${drag ? 'live' : ''} ${isHover ? 'drop-hover' : ''} ${isTouch ? 'tappable' : ''}`}
              onClick={() => {
                if (isTouch && !drag) selectCommit(i);
              }}
              onDoubleClick={() => {
                if (!isTouch) selectCommit(i);
              }}
            >
              <span className="gr-node" />
              <span className="gr-sha">
                <b className="gr-prefix">{c.sha.slice(0, plen)}</b>
                {c.sha.slice(plen)}
              </span>
              <span className="gr-msg">{c.message}</span>
              {isHead && !drag && (
                <span className="gr-head" onPointerDown={startDrag} title="drag onto target commit">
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
