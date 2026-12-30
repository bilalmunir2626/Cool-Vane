// Small React helpers shared by the UI kit.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** True while a CSS media query matches, e.g. useMediaQuery('(max-width: 640px)'). */
export function useMediaQuery(query) {
  const get = () => typeof window !== 'undefined' && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Keeps something on screen long enough to animate out.
 * Returns { mounted, shown }: render while mounted, add the "open" look while shown.
 */
export function usePresence(open, exitMs = 280) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      // Two frames so the browser paints the closed state first, then animates to open.
      let id2;
      const id1 = requestAnimationFrame(() => {
        id2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(id1);
        cancelAnimationFrame(id2);
      };
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : exitMs);
    return () => clearTimeout(t);
  }, [open, exitMs]);
  return { mounted, shown };
}

/**
 * Makes a table fit its place, so the last columns are never cut off.
 * Returns a step. 0 is the normal look; while the table is still too wide it goes up by one, and the
 * table decides what each step looks like (tighter, fewer columns, cards). It is measured before the
 * browser paints, so nobody sees the cut-off table. When the place gets wider it starts again from 0.
 */
export function useTableFit(boxRef, isPhone = false) {
  const [step, setStep] = useState(0);
  const chosenAt = useRef(0); // how wide the place was when this step was chosen
  const measure = useRef(null);

  useLayoutEffect(() => {
    measure.current = () => {
      const box = boxRef.current;
      if (!box) return;
      const width = box.clientWidth;
      const table = box.querySelector('table');
      if (table && table.offsetWidth > table.parentElement.clientWidth) {
        chosenAt.current = width;
        setStep(step + 1);
      } else if (step > 0 && width > chosenAt.current + 24) {
        // 24 is more than a scroll bar: one that comes and goes must not make the list jump back and forth.
        chosenAt.current = width;
        setStep(0);
      } else {
        chosenAt.current = Math.min(chosenAt.current, width);
      }
    };
    measure.current();
  });

  // The window changed, or the text got wider because its font arrived late.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const observer = new ResizeObserver(() => measure.current?.());
    observer.observe(box);
    const table = box.querySelector('table');
    if (table) observer.observe(table);
    return () => observer.disconnect();
  }, [boxRef, step, isPhone]);

  return step;
}

let lockCount = 0;
/** Stops the page behind a sheet or dialog from scrolling. Works with several open at once. */
export function useLockBodyScroll(active) {
  useEffect(() => {
    if (!active) return undefined;
    lockCount += 1;
    if (lockCount === 1) {
      const scrollbar = window.innerWidth - document.documentElement.clientWidth;
      document.documentElement.style.setProperty('--scrollbar-gap', `${scrollbar}px`);
      document.documentElement.classList.add('scroll-locked');
    }
    return () => {
      lockCount -= 1;
      if (lockCount === 0) {
        document.documentElement.classList.remove('scroll-locked');
        document.documentElement.style.removeProperty('--scrollbar-gap');
      }
    };
  }, [active]);
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps keyboard focus inside a dialog while it is open, closes it on Escape,
 * and puts focus back where it was when it closes.
 */
export function useFocusTrap(ref, active, onEscape) {
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  useEffect(() => {
    if (!active || !ref.current) return undefined;
    const node = ref.current;
    const previous = document.activeElement;

    const first = node.querySelector('[data-autofocus]') || node.querySelector(FOCUSABLE) || node;
    first.focus({ preventScroll: true });

    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        escapeRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...node.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    }
    node.addEventListener('keydown', onKey);
    return () => {
      node.removeEventListener('keydown', onKey);
      // If the button that opened it is gone (e.g. the row was deleted) or can't be pressed right now, keep focus in the panel underneath.
      if (previous && previous.isConnected && typeof previous.focus === 'function') previous.focus({ preventScroll: true });
      if (document.activeElement !== previous) [...document.querySelectorAll('.sheet.is-open .sheet__panel')].filter((p) => p !== node).pop()?.focus({ preventScroll: true });
    };
  }, [ref, active]);
}

/**
 * A pop-up list that hangs off a box (e.g. suggestions under a text box) and is never hidden:
 * it is drawn in a layer above everything (not inside the form), so buttons, other rows, a scroll
 * area or the edge of a pop-up panel can't cover or cut it.
 *   const layer = useAnchoredLayer(boxRef, open);
 *   createPortal(<ul style={layer.style}>…</ul>, layer.container)
 * Opens below the box, or above it when there is more room there (phone keyboards).
 * Follows the box when the page or panel scrolls, and hides while the box is scrolled out of view.
 * align: the side of the box the list lines up with, when the list is the wider one of the two.
 */
export function useAnchoredLayer(anchorRef, open, { maxHeight = 264, minWidth = 260, gap = 4, align = 'start' } = {}) {
  const [layer, setLayer] = useState({ style: { position: 'fixed', visibility: 'hidden' }, container: null, placement: 'below' });

  useLayoutEffect(() => {
    if (!open) return undefined;
    let frame = 0;
    const place = () => {
      const box = anchorRef.current;
      if (!box) return;
      const r = box.getBoundingClientRect();
      const vv = window.visualViewport;
      const viewTop = vv ? vv.offsetTop : 0;
      const viewH = vv ? vv.height : window.innerHeight;
      const viewW = document.documentElement.clientWidth;
      // Hide while the box is scrolled out of its panel or list (instead of floating over headers).
      const clip = box.closest('.sheet__body, .page, main') || document.documentElement;
      const c = clip === document.documentElement ? { top: viewTop, bottom: viewTop + viewH } : clip.getBoundingClientRect();
      const hidden = r.bottom < c.top + 4 || r.top > c.bottom - 4;
      const below = viewTop + viewH - r.bottom - gap - 8;
      const above = r.top - viewTop - gap - 8;
      const placement = below >= Math.min(maxHeight, 160) || below >= above ? 'below' : 'above';
      const room = Math.max(120, Math.min(maxHeight, placement === 'below' ? below : above));
      const width = Math.min(Math.max(r.width, minWidth), viewW - 16);
      const rtl = getComputedStyle(box).direction === 'rtl';
      let left = rtl === (align === 'start') ? r.right - width : r.left;
      left = Math.min(Math.max(8, left), viewW - width - 8);
      const style = { position: 'fixed', left, width, maxHeight: room, visibility: hidden ? 'hidden' : 'visible' };
      if (placement === 'below') style.top = r.bottom + gap;
      else style.bottom = window.innerHeight - r.top + gap;
      // Inside a pop-up panel, draw in that pop-up's own layer (so it sits above the panel); else above the page.
      setLayer({ style, container: box.closest('.sheet') || document.body, placement });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    place();
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
    };
  }, [anchorRef, open, maxHeight, minWidth, gap, align]);

  return layer;
}
