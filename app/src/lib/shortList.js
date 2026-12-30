// Lists stay short: the first five rows, and a "Show all" button for the rest (components/ShowAll.jsx).
// For every card or list that would get longer with each new record.

export const SHORT = 5;

/**
 * The rows of a list while it is short: the first five.
 * isKept: finds the one row that has to stay in sight, like the one that was just saved. When that one comes
 * later in the list it takes the fifth place, so the list never gets longer.
 */
export function shortList(rows, isKept = () => false) {
  const kept = rows.slice(SHORT).find((row) => isKept(row));
  return kept ? [...rows.slice(0, SHORT - 1), kept] : rows.slice(0, SHORT);
}
