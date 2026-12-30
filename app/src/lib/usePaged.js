// Pages for a list that is already searched, filtered and sorted as a whole.
// Computers: page numbers. Phones: a "Load more" button that adds rows below.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { prefersReducedMotion, useMediaQuery } from './hooks.js';
import { DEFAULT_PAGE_SIZE, clampPage, normalizePageSize, pageCount, pageOf, pageSizeKey, shownRange, visibleRows } from './paging.js';

const PHONE = '(max-width: 720px)'; // the same width where lists turn into cards

function readSize(key) {
  try {
    return normalizePageSize(localStorage.getItem(key));
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

/**
 * rows: the full list, already filtered and sorted.
 * list: name used to remember "rows per page" for this list ('leads', 'jobs'...).
 * resetKey: changes when search, tab, filter or sort change, to go back to page 1.
 * revealId: a just-added row; the list jumps to the page that shows it.
 * Attach `topRef` to the element above the list, so changing page can bring it into view.
 */
export function usePaged(rows, { list, resetKey = '', revealId = null, rowKey = 'id' }) {
  const { user } = useAuth();
  const storageKey = pageSizeKey(user?.id, list);
  const grow = useMediaQuery(PHONE);
  const [size, setSizeState] = useState(() => readSize(storageKey));
  const [page, setPage] = useState(1);
  const topRef = useRef(null);

  // Someone else signs in on this computer: use their own choice.
  const [sizeFor, setSizeFor] = useState(storageKey);
  if (sizeFor !== storageKey) {
    setSizeFor(storageKey);
    setSizeState(readSize(storageKey));
  }

  // New search, tab, filter or sort: start again from the first page.
  const [lastReset, setLastReset] = useState(resetKey);
  if (lastReset !== resetKey) {
    setLastReset(resetKey);
    setPage(1);
  }

  const total = rows.length;
  const current = clampPage(page, total, size);

  // A row that was just added: open the page that holds it, so the person sees it glow.
  const revealed = useRef(null);
  useEffect(() => {
    if (!revealId) revealed.current = null; // the same row can be shown again after its next change
    if (!revealId || revealed.current === revealId) return;
    const index = rows.findIndex((r) => r[rowKey] === revealId);
    if (index < 0) return;
    revealed.current = revealId;
    setPage(pageOf(index, size));
  }, [revealId, rows, rowKey, size]);

  const bringIntoView = useCallback(() => {
    const el = topRef.current;
    if (!el) return;
    // Only scroll when the top of the list is hidden under the top bar or above the screen.
    if (el.getBoundingClientRect().top < 80) el.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, []);

  const goTo = useCallback(
    (p) => {
      setPage(clampPage(p, total, size));
      requestAnimationFrame(bringIntoView);
    },
    [total, size, bringIntoView],
  );

  const setSize = useCallback(
    (next) => {
      const n = normalizePageSize(next);
      // Keep the first row the person was looking at on screen.
      setPage(pageOf((current - 1) * size, n));
      setSizeState(n);
      try {
        localStorage.setItem(storageKey, String(n));
      } catch {
        /* private mode: the choice just isn't remembered */
      }
    },
    [current, size, storageKey],
  );

  const { from, to } = shownRange(total, current, size, { grow });
  return {
    rows: visibleRows(rows, current, size, { grow }),
    total,
    page: current,
    pageCount: pageCount(total, size),
    size,
    grow,
    from,
    to,
    moreCount: Math.min(size, total - to),
    goTo,
    setSize,
    loadMore: () => setPage(current + 1),
    topRef,
  };
}
