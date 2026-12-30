// Sums for drawing a chart with columns: round numbers for the lines behind it, and which columns get a name.

const ROUND = [1, 2, 2.5, 5];

/**
 * The lines behind the columns, from the highest to the lowest: { max, min, ticks }.
 * low is zero or less, high is zero or more, in whole minor units. The step between two lines is always a
 * round number (1, 2, 2.5 or 5 with zeros) and there are at most `most` steps. Null when there is nothing to draw.
 */
export function niceScale(low, high, most = 6) {
  if (low === 0 && high === 0) return null;
  for (let size = 1; ; size *= 10) {
    for (const round of ROUND) {
      const step = round * size;
      const up = Math.ceil(high / step);
      const down = Math.ceil(-low / step);
      if (Number.isInteger(step) && up + down <= most) {
        const ticks = Array.from({ length: up + down + 1 }, (_, i) => (up - i) * step);
        return { max: up * step, min: 0 - down * step, ticks };
      }
    }
  }
}

const EVERY = { day: [1, 2, 5, 7, 10, 15], month: [1, 2, 3, 6, 12], year: [1, 2, 5, 10] };

/** A name under each column, or under every second, fifth and so on. fits: how many names there is room for. */
export function nameEvery(unit, count, fits) {
  return EVERY[unit].find((n) => Math.ceil(count / n) <= fits) || count;
}

/**
 * The names under the columns: under every how many columns there is one, and which is the last: { every, last, aside }.
 * width: of all columns together, name: of the longest name, in pixels. A name in the middle of the last column would
 * stick out of the card: then it stands a little aside (aside: true), and without room for that it is left out.
 */
export function placeNames(unit, count, width, name) {
  const [GAP, OUT] = [16, 6]; // between two names, and how far the last one may stick out
  const every = nameEvery(unit, count, Math.max(1, Math.floor(width / (name + GAP))));
  const column = width / count;
  const last = Math.floor((count - 1) / every) * every;
  const over = name / 2 - (width - (last + 0.5) * column) - OUT;
  if (over <= 0 || last === 0) return { every, last, aside: false };
  const fits = every * column - over - name >= GAP / 2;
  return fits ? { every, last, aside: true } : { every, last: last - every, aside: false };
}
