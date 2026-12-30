import { describe, it, expect } from 'vitest';
import { nameEvery, niceScale, placeNames } from './chart.js';

describe('the lines behind the columns', () => {
  it('are round numbers around the highest and the lowest column', () => {
    expect(niceScale(-900000, 1500000)).toEqual({ max: 1500000, min: -1000000, ticks: [1500000, 1000000, 500000, 0, -500000, -1000000] });
    expect(niceScale(0, 4100)).toEqual({ max: 5000, min: 0, ticks: [5000, 4000, 3000, 2000, 1000, 0] });
    expect(niceScale(-12, 0)).toEqual({ max: 0, min: -12, ticks: [0, -2, -4, -6, -8, -10, -12] });
  });
  it('always hold every column, with 2 to 6 steps, and never a minus zero', () => {
    for (const high of [0, 1, 7, 99, 1001, 24999, 987654321, 31415926535]) {
      for (const low of [0, -1, -350, -80000, -987654321]) {
        const scale = niceScale(low, high);
        if (low === 0 && high === 0) {
          expect(scale).toBeNull();
          continue;
        }
        const { max, min, ticks } = scale;
        expect(max).toBeGreaterThanOrEqual(high);
        expect(min).toBeLessThanOrEqual(low);
        expect(ticks[0]).toBe(max);
        expect(ticks[ticks.length - 1]).toBe(min);
        expect(ticks.length - 1).toBeLessThanOrEqual(6);
        expect(ticks.filter((n) => n === 0)).toHaveLength(1);
        for (const n of [max, min, ...ticks]) {
          expect(Number.isInteger(n)).toBe(true);
          expect(Object.is(n, -0)).toBe(false);
        }
      }
    }
  });
});

describe('the names under the columns', () => {
  it('leave some out when there is no room for all', () => {
    expect(nameEvery('day', 31, 40)).toBe(1);
    expect(nameEvery('day', 31, 7)).toBe(5);
    expect(nameEvery('day', 7, 7)).toBe(1);
    expect(nameEvery('month', 12, 6)).toBe(2);
    expect(nameEvery('month', 36, 5)).toBe(12);
    expect(nameEvery('year', 27, 6)).toBe(5);
  });
  it('keep at least the first one', () => {
    expect(nameEvery('day', 45, 1)).toBe(45);
    expect(nameEvery('month', 3, 0)).toBe(3);
  });
  it('never stand on each other, and never stick out of the card', () => {
    for (const [unit, counts] of Object.entries({ day: [2, 7, 28, 30, 31, 45], month: [1, 3, 12, 14, 36], year: [4, 10, 27] })) {
      for (const count of counts) {
        for (let width = 120; width <= 1000; width += 7) {
          for (const name of [28, 45, 62, 75]) {
            const { every, last, aside } = placeNames(unit, count, width, name);
            const column = width / count;
            const at = [];
            for (let i = 0; i < count; i += every) if (i <= last) at.push((i + 0.5) * column);
            if (aside) at[at.length - 1] = width + 6 - name / 2; // its end is 6 pixels past the last column
            const where = `${unit} ${count} ${width} ${name}`;
            if (at.length > 1) expect(at[at.length - 1] + name / 2, where).toBeLessThanOrEqual(width + 6.001);
            for (let i = 1; i < at.length; i += 1) expect(at[i] - at[i - 1] - name, where).toBeGreaterThanOrEqual(8 - 0.001);
          }
        }
      }
    }
  });
});
