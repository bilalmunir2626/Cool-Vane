import { describe, expect, it } from 'vitest';
import { BOX, MAX_NUMBERS, addPoint, numbersIn, signaturePath } from './signature.js';

describe('the signature', () => {
  it('keeps whole numbers inside the box and leaves out what adds nothing', () => {
    let line = addPoint([], -5, 10.4);
    expect(line).toEqual([0, 10]);
    expect(addPoint(line, 1, 11)).toBe(line);
    line = addPoint(line, 700, 400);
    expect(line).toEqual([0, 10, BOX.width, BOX.height]);
  });
  it('draws dots, short and long lines', () => {
    expect(signaturePath([])).toBe('');
    expect(signaturePath([[]])).toBe('');
    expect(signaturePath([[10, 20]])).toBe('M10 20h0.1');
    expect(signaturePath([[10, 20, 30, 40]])).toBe('M10 20L30 40');
    expect(signaturePath([[0, 0, 10, 10, 20, 0], [5, 5]])).toBe('M0 0Q10 10 15 5L20 0M5 5h0.1');
  });
  it('does not trust what is in the database', () => {
    expect(signaturePath([null, 'x', [1, '"><script>'], [1, null, 3, 4], [1, 2]])).toBe('M1 2h0.1');
  });
  it('always fits in the database', () => {
    // The longest numbers, and as many lines as possible: "[[600,300],[600,300],...]"
    const lines = Array.from({ length: MAX_NUMBERS / 2 }, () => [600, 300]);
    expect(numbersIn(lines)).toBe(MAX_NUMBERS);
    // Postgres writes a space after every comma.
    expect(JSON.stringify(lines).replaceAll(',', ', ').length).toBeLessThan(60_000);
  });
});
