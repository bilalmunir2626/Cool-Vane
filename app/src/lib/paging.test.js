import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  clampPage,
  normalizePageSize,
  pageButtons,
  pageCount,
  pageOf,
  pageSizeKey,
  shownRange,
  visibleRows,
} from './paging.js';

const list = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}` }));
const ids = (rows) => rows.map((r) => r.id);

describe('page sizes', () => {
  it('offers 10, 25, 50 and 100, with 10 by default', () => {
    expect(PAGE_SIZES).toEqual([10, 25, 50, 100]);
    expect(DEFAULT_PAGE_SIZE).toBe(10);
  });

  it('accepts only the offered sizes (bad saved values fall back to 10)', () => {
    expect(normalizePageSize('25')).toBe(25);
    expect(normalizePageSize(100)).toBe(100);
    expect(normalizePageSize(null)).toBe(10);
    expect(normalizePageSize('7')).toBe(10);
    expect(normalizePageSize('abc')).toBe(10);
  });

  it('remembers the choice per user and per list', () => {
    expect(pageSizeKey('u1', 'leads')).toBe('pageSize:u1:leads');
    expect(pageSizeKey('u2', 'leads')).not.toBe(pageSizeKey('u1', 'leads'));
    expect(pageSizeKey('u1', 'jobs')).not.toBe(pageSizeKey('u1', 'leads'));
  });
});

describe('pages', () => {
  it('counts pages', () => {
    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(10, 10)).toBe(1);
    expect(pageCount(11, 10)).toBe(2);
    expect(pageCount(248, 25)).toBe(10);
  });

  it('keeps the page inside the list (e.g. after deleting the last row of the last page)', () => {
    expect(clampPage(3, 21, 10)).toBe(3);
    expect(clampPage(3, 20, 10)).toBe(2);
    expect(clampPage(0, 50, 10)).toBe(1);
    expect(clampPage(-2, 50, 10)).toBe(1);
    expect(clampPage(5, 0, 10)).toBe(1);
  });

  it('finds the page that holds a row', () => {
    expect(pageOf(0, 10)).toBe(1);
    expect(pageOf(9, 10)).toBe(1);
    expect(pageOf(10, 10)).toBe(2);
    expect(pageOf(247, 25)).toBe(10);
  });
});

describe('rows on screen', () => {
  const rows = list(23);

  it('computers: one page at a time, last page may be short', () => {
    expect(ids(visibleRows(rows, 1, 10))).toEqual(ids(rows.slice(0, 10)));
    expect(ids(visibleRows(rows, 2, 10))).toEqual(ids(rows.slice(10, 20)));
    expect(ids(visibleRows(rows, 3, 10))).toEqual(['r21', 'r22', 'r23']);
    expect(ids(visibleRows(rows, 9, 10))).toEqual(['r21', 'r22', 'r23']); // clamped
  });

  it('phones: "Load more" keeps earlier rows and adds the next ones below', () => {
    expect(visibleRows(rows, 1, 10, { grow: true })).toHaveLength(10);
    expect(visibleRows(rows, 2, 10, { grow: true })).toHaveLength(20);
    expect(visibleRows(rows, 3, 10, { grow: true })).toHaveLength(23);
    expect(visibleRows(rows, 3, 10, { grow: true })[0].id).toBe('r1');
  });

  it('every row appears exactly once across the pages', () => {
    const seen = [1, 2, 3].flatMap((p) => ids(visibleRows(rows, p, 10)));
    expect(seen).toEqual(ids(rows));
  });

  it('"Showing 11–20 of 23"', () => {
    expect(shownRange(23, 1, 10)).toEqual({ from: 1, to: 10 });
    expect(shownRange(23, 2, 10)).toEqual({ from: 11, to: 20 });
    expect(shownRange(23, 3, 10)).toEqual({ from: 21, to: 23 });
    expect(shownRange(23, 2, 10, { grow: true })).toEqual({ from: 1, to: 20 });
    expect(shownRange(0, 1, 10)).toEqual({ from: 0, to: 0 });
  });
});

describe('page buttons', () => {
  it('shows every page when there are 7 or fewer', () => {
    expect(pageButtons(1, 1)).toEqual([1]);
    expect(pageButtons(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('uses … for long lists and always shows the first, current and last page', () => {
    expect(pageButtons(1, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20]);
    expect(pageButtons(10, 20)).toEqual([1, 'gap', 9, 10, 11, 'gap', 20]);
    expect(pageButtons(20, 20)).toEqual([1, 'gap', 16, 17, 18, 19, 20]);
    for (let c = 1; c <= 20; c += 1) {
      const b = pageButtons(c, 20);
      expect(b).toHaveLength(7); // the bar never changes width
      expect(b).toContain(c);
      expect(b[0]).toBe(1);
      expect(b[6]).toBe(20);
    }
  });
});
