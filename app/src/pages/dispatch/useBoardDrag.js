// Drag and drop on the dispatch board (mouse and pen; on touch screens a tap opens "Reschedule").
// Drop places are marked in the page with data attributes:
//   data-drop="time"    data-lane, data-day, data-from, data-to  (a technician's hours on one day)
//   data-drop="anytime" data-lane, data-day                       (the "Any time" row)
//   data-drop="cell"    data-lane, data-day                       (one day of one technician, week board)
//   data-drop="tray"                                              (back to "To schedule")
// While dragging, only the drop target changes React state; the floating card moves with
// direct style updates in animation frames, so it stays smooth even with many jobs on screen.
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_DURATION, SNAP, clampStart, snapMinutes } from '../../lib/dispatch.js';

const START_DISTANCE = 5; // px before a press becomes a drag (so a click still opens the job)
const EDGE = 56; // px from the edge of the board where it scrolls by itself
const MAX_SPEED = 18; // px per frame

function sameTarget(a, b) {
  if (!a || !b) return a === b;
  return a.type === b.type && a.lane === b.lane && a.day === b.day && a.start === b.start;
}

/** What is under the pointer. pxPerMin and grabMin turn the pointer height into a start time. */
function targetAt(x, y, { pxPerMin, grabMin, duration }) {
  const els = document.elementsFromPoint(x, y);
  const el = els.find((e) => e.dataset && e.dataset.drop);
  if (!el) return null;
  const { drop, lane, day } = el.dataset;
  if (drop === 'tray') return { type: 'tray', tray: true };
  if (drop === 'cell') return { type: 'cell', lane, day };
  if (drop === 'anytime') return { type: 'anytime', lane, day, start: null };
  if (drop === 'time') {
    const from = Number(el.dataset.from);
    const to = Number(el.dataset.to);
    const rect = el.getBoundingClientRect();
    const raw = from + (y - rect.top) / pxPerMin - grabMin;
    const start = clampStart(snapMinutes(raw, SNAP), duration, from, to);
    return { type: 'time', lane, day, start };
  }
  return null;
}

export function useBoardDrag({ onDrop, pxPerMin = 1, enabled = true }) {
  const [drag, setDrag] = useState(null); // { job, target }
  const ghostRef = useRef(null);
  const scrollersRef = useRef([]);
  const state = useRef(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  /** Elements that should scroll by themselves when the card is held near their edge. */
  const registerScroller = useCallback((el) => {
    if (el && !scrollersRef.current.includes(el)) scrollersRef.current.push(el);
    scrollersRef.current = scrollersRef.current.filter((x) => x.isConnected);
  }, []);

  const cleanup = useCallback(() => {
    const s = state.current;
    if (!s) return;
    cancelAnimationFrame(s.frame);
    window.removeEventListener('pointermove', s.onMove);
    window.removeEventListener('pointerup', s.onUp);
    window.removeEventListener('pointercancel', s.onCancel);
    window.removeEventListener('keydown', s.onKey, true);
    document.documentElement.classList.remove('is-dragging-job');
    state.current = null;
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const startDrag = useCallback(
    (e, job, { grabMin = 0 } = {}) => {
      if (!enabled || e.button !== 0 || e.pointerType === 'touch') return;
      cleanup();
      const duration = job.duration_min || DEFAULT_DURATION;
      const s = {
        job,
        x0: e.clientX,
        y0: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        target: null,
        frame: 0,
        opts: { pxPerMin, grabMin, duration },
      };

      const paint = () => {
        s.frame = 0;
        if (!state.current) return;
        if (ghostRef.current) {
          ghostRef.current.style.transform = `translate3d(${s.x + 14}px, ${s.y + 12}px, 0)`;
          ghostRef.current.dataset.placed = '1';
        }
        // Scroll the board when the card is held near its edge.
        let scrolled = false;
        for (const el of scrollersRef.current) {
          if (!el.isConnected) continue;
          const r = el.getBoundingClientRect();
          if (s.x < r.left || s.x > r.right || s.y < r.top - EDGE || s.y > r.bottom + EDGE) continue;
          const dy = s.y < r.top + EDGE ? -1 + (s.y - r.top) / EDGE : s.y > r.bottom - EDGE ? 1 - (r.bottom - s.y) / EDGE : 0;
          const dx = s.x < r.left + EDGE ? -1 + (s.x - r.left) / EDGE : s.x > r.right - EDGE ? 1 - (r.right - s.x) / EDGE : 0;
          const vy = Math.round(Math.max(-1, Math.min(1, dy)) * MAX_SPEED);
          const vx = Math.round(Math.max(-1, Math.min(1, dx)) * MAX_SPEED);
          if (vy && el.scrollHeight > el.clientHeight) {
            const before = el.scrollTop;
            el.scrollTop += vy;
            scrolled = scrolled || el.scrollTop !== before;
          }
          if (vx && el.scrollWidth > el.clientWidth) {
            const before = el.scrollLeft;
            el.scrollLeft += vx;
            scrolled = scrolled || el.scrollLeft !== before;
          }
        }
        const next = targetAt(s.x, s.y, s.opts);
        if (!sameTarget(next, s.target)) {
          s.target = next;
          setDrag({ job: s.job, target: next });
        }
        if (scrolled) s.frame = requestAnimationFrame(paint);
      };

      s.onMove = (ev) => {
        s.x = ev.clientX;
        s.y = ev.clientY;
        if (!s.active) {
          if (Math.hypot(s.x - s.x0, s.y - s.y0) < START_DISTANCE) return;
          s.active = true;
          document.documentElement.classList.add('is-dragging-job');
          window.getSelection?.()?.removeAllRanges();
          setDrag({ job: s.job, target: null });
        }
        ev.preventDefault();
        if (!s.frame) s.frame = requestAnimationFrame(paint);
      };
      s.onUp = (ev) => {
        const wasActive = s.active;
        if (wasActive) {
          s.x = ev.clientX;
          s.y = ev.clientY;
          const target = targetAt(s.x, s.y, s.opts);
          // The press ended a drag, so the click that follows must not open the job.
          const swallow = (c) => {
            c.stopPropagation();
            c.preventDefault();
          };
          window.addEventListener('click', swallow, { capture: true, once: true });
          setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
          cleanup();
          setDrag(null);
          if (target) onDropRef.current(s.job, target);
          return;
        }
        cleanup();
      };
      s.onCancel = () => {
        cleanup();
        setDrag(null);
      };
      s.onKey = (ev) => {
        if (ev.key === 'Escape' && s.active) {
          ev.preventDefault();
          ev.stopPropagation();
          s.onCancel();
        }
      };
      state.current = s;
      window.addEventListener('pointermove', s.onMove, { passive: false });
      window.addEventListener('pointerup', s.onUp);
      window.addEventListener('pointercancel', s.onCancel);
      window.addEventListener('keydown', s.onKey, true);
    },
    [enabled, pxPerMin, cleanup],
  );

  return { drag, startDrag, ghostRef, registerScroller };
}
