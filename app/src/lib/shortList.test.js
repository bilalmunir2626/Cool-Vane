import { describe, expect, it } from 'vitest';
import { SHORT, shortList } from './shortList.js';

const list = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
const ids = (rows) => rows.map((r) => r.id);

describe('a short list', () => {
  it('shows five rows at most', () => {
    expect(SHORT).toBe(5);
    expect(shortList([])).toEqual([]);
    expect(ids(shortList(list(3)))).toEqual([1, 2, 3]);
    expect(ids(shortList(list(5)))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(shortList(list(6)))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(shortList(list(2000)))).toEqual([1, 2, 3, 4, 5]);
  });

  it('keeps one row in sight without getting longer', () => {
    const keep = (id) => (row) => row.id === id;
    expect(ids(shortList(list(30), keep(1)))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(shortList(list(30), keep(5)))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(shortList(list(30), keep(6)))).toEqual([1, 2, 3, 4, 6]);
    expect(ids(shortList(list(30), keep(30)))).toEqual([1, 2, 3, 4, 30]);
  });

  it('is the normal short list when the row to keep is not there (any more)', () => {
    expect(ids(shortList(list(30), (row) => row.id === 99))).toEqual([1, 2, 3, 4, 5]);
    expect(ids(shortList(list(4), (row) => row.id === 99))).toEqual([1, 2, 3, 4]);
  });

  it('leaves the full list as it was', () => {
    const rows = list(8);
    shortList(rows, (row) => row.id === 8);
    expect(ids(rows)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
