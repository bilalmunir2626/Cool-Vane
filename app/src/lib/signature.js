// The customer's signature: lines, not a picture, so it stays sharp and small. A line is [x, y, x, y, ...] in whole
// numbers, in a box of 600 by 300.
export const BOX = { width: 600, height: 300 };
const NEAR = 3; // points closer than this add nothing
export const MAX_NUMBERS = 8000; // fits in what the database keeps for one signature

const clamp = (value, max) => Math.min(max, Math.max(0, Math.round(value)));

/** The line with one more point. The same line when nothing changed. */
export function addPoint(line, x, y) {
  const px = clamp(x, BOX.width);
  const py = clamp(y, BOX.height);
  const n = line.length;
  if (n && Math.hypot(px - line[n - 2], py - line[n - 1]) < NEAR) return line;
  return [...line, px, py];
}

export const numbersIn = (lines) => lines.reduce((n, line) => n + line.length, 0);

/** The lines as one path for an svg, with soft corners. A single point is a dot. */
export function signaturePath(lines) {
  return lines
    .filter((line) => Array.isArray(line) && line.length >= 2 && line.every(Number.isFinite))
    .map((line) => {
      if (line.length === 2) return `M${line[0]} ${line[1]}h0.1`;
      if (line.length === 4) return `M${line[0]} ${line[1]}L${line[2]} ${line[3]}`;
      let path = `M${line[0]} ${line[1]}`;
      for (let i = 2; i < line.length - 3; i += 2) path += `Q${line[i]} ${line[i + 1]} ${(line[i] + line[i + 2]) / 2} ${(line[i + 1] + line[i + 3]) / 2}`;
      return `${path}L${line[line.length - 2]} ${line[line.length - 1]}`;
    })
    .join('');
}
