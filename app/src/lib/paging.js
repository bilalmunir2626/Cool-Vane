// Splitting long lists into pages. Pure functions, so they are easy to test.
// The list is always searched, filtered and sorted as a whole first; only then is one page cut out.

export const PAGE_SIZES = [10, 25, 50, 100];
export const DEFAULT_PAGE_SIZE = 10;

/** A page size from storage or a picker: anything unexpected falls back to 10. */
export function normalizePageSize(value) {
  const n = Number(value);
  return PAGE_SIZES.includes(n) ? n : DEFAULT_PAGE_SIZE;
}

/** How many pages a list needs (at least 1, so "page 1 of 1" is always valid). */
export function pageCount(total, size) {
  return Math.max(1, Math.ceil(Math.max(0, total) / size));
}

/** Keeps a page number inside the list, e.g. after the last row of the last page was deleted. */
export function clampPage(page, total, size) {
  const p = Math.floor(Number(page)) || 1;
  return Math.min(Math.max(1, p), pageCount(total, size));
}

/** The page (from 1) that holds the row at this position (from 0). */
export function pageOf(index, size) {
  return Math.floor(Math.max(0, index) / size) + 1;
}

/**
 * The rows to show.
 * Computers: one page at a time. Phones ("grow"): everything up to this page, so "Load more" adds below.
 */
export function visibleRows(rows, page, size, { grow = false } = {}) {
  const p = clampPage(page, rows.length, size);
  return rows.slice(grow ? 0 : (p - 1) * size, p * size);
}

/** First and last row numbers shown, counted from 1: "Showing 11–20 of 248". */
export function shownRange(total, page, size, { grow = false } = {}) {
  if (total <= 0) return { from: 0, to: 0 };
  const p = clampPage(page, total, size);
  return { from: grow ? 1 : (p - 1) * size + 1, to: Math.min(total, p * size) };
}

/**
 * Page buttons to show, with 'gap' for "…".
 * Always the same number of slots once there are many pages, so the buttons do not jump around:
 * 1 2 3 4 5 … 20  /  1 … 9 10 11 … 20  /  1 … 16 17 18 19 20
 */
export function pageButtons(current, count) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const c = Math.min(Math.max(1, current), count);
  if (c <= 4) return [1, 2, 3, 4, 5, 'gap', count];
  if (c >= count - 3) return [1, 'gap', count - 4, count - 3, count - 2, count - 1, count];
  return [1, 'gap', c - 1, c, c + 1, 'gap', count];
}

/** Where each person's choice is remembered: per user and per list. */
export function pageSizeKey(userId, list) {
  return `pageSize:${userId || 'guest'}:${list}`;
}
