// What a technician typed and signed before they pressed "Finish job". Kept in this tab, so closing the panel by
// accident, or a phone that loads the page again after taking a photo, loses nothing.
const key = (userId, jobId) => `app.visit.${userId}.${jobId}`;

export function readDraft(userId, jobId) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key(userId, jobId)));
    return draft && typeof draft.note === 'string' && typeof draft.name === 'string' && (draft.lines === null || Array.isArray(draft.lines)) ? draft : null;
  } catch {
    return null;
  }
}

/** draft: { note, name, lines }. lines: null = the signature wasn't touched. */
export function saveDraft(userId, jobId, draft) {
  try {
    if (draft) sessionStorage.setItem(key(userId, jobId), JSON.stringify(draft));
    else sessionStorage.removeItem(key(userId, jobId));
  } catch {
    // No room or not allowed: then only this panel remembers it.
  }
}
