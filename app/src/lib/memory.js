// Lists that stay in memory while the app is open: the staff, the parts, the company's own services.
// They were read with the rights of the person who is signed in. When someone else signs in on the same
// computer, or their access changes, everything is forgotten and read again.
const lists = new Set();

/** A Map that is emptied when someone else signs in. */
export function personalMap() {
  const map = new Map();
  lists.add(map);
  return map;
}

export function forgetLists() {
  lists.forEach((map) => map.clear());
}
