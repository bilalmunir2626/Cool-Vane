// The photos of a job: links to look at them, and sending new ones. Sending goes on when the panel is closed, one photo
// after the other, so a slow connection in a basement is no problem.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { personalMap } from './memory.js';
import { patchMyJob } from './useMyJobs.js';
import { addPhoto, forgetLink, photoLinks, photoPath, preparePhoto, rememberLink } from './visitApi.js';

const NONE = [];
const queues = personalMap(); // job id -> { items, listeners, running }
let nextKey = 1;

function queueFor(jobId) {
  // One item: { key, path, file, blob, url, state: 'waiting' | 'sending' | 'failed', error }
  if (!queues.has(jobId)) queues.set(jobId, { items: NONE, listeners: new Set(), running: false });
  return queues.get(jobId);
}
function setItems(queue, items) {
  queue.items = items;
  queue.listeners.forEach((fn) => fn());
}
const patchItem = (queue, key, patch) => setItems(queue, queue.items.map((i) => (i.key === key ? { ...i, ...patch } : i)));

async function send(queue, companyId, jobId) {
  if (queue.running) return;
  queue.running = true;
  for (;;) {
    const item = queue.items.find((i) => i.state === 'waiting');
    if (!item) break;
    patchItem(queue, item.key, { state: 'sending', error: null });
    try {
      let { blob, url } = item;
      if (!blob) {
        blob = await preparePhoto(item.file);
        url = URL.createObjectURL(blob);
        patchItem(queue, item.key, { blob, url, file: null });
      }
      const photo = await addPhoto(item.path, blob);
      rememberLink(photo.path, url);
      patchMyJob(companyId, jobId, (job) => (job.photos.some((p) => p.id === photo.id) ? job : { ...job, photos: [...job.photos, photo] }));
      setItems(queue, queue.items.filter((i) => i.key !== item.key));
    } catch (error) {
      patchItem(queue, item.key, { state: 'failed', error });
    }
  }
  queue.running = false;
}

/** { items, add(files), retry(key), drop(key) }: the photos that are on their way. */
export function usePhotoQueue(companyId, jobId) {
  const queue = queueFor(jobId);
  const items = useSyncExternalStore(
    useCallback(
      (fn) => {
        queue.listeners.add(fn);
        return () => queue.listeners.delete(fn);
      },
      [queue],
    ),
    () => queue.items,
  );
  const add = (files) => {
    setItems(queue, [...queue.items, ...files.map((file) => ({ key: nextKey++, path: photoPath(companyId, jobId), file, blob: null, url: null, state: 'waiting', error: null }))]);
    send(queue, companyId, jobId);
  };
  const retry = (key) => {
    patchItem(queue, key, { state: 'waiting', error: null });
    send(queue, companyId, jobId);
  };
  const drop = (key) => setItems(queue, queue.items.filter((i) => i.key !== key));
  return { items, add, retry, drop };
}

/** { links, again }: path -> link, undefined while loading, null when the photo can't be opened. again(path): the link stopped working. */
export function usePhotoLinks(photos) {
  const [links, setLinks] = useState({});
  const [tries, setTries] = useState(0);
  const paths = photos.map((p) => p.path).join('\n');
  useEffect(() => {
    if (!paths) return undefined;
    let alive = true;
    const list = paths.split('\n');
    photoLinks(list)
      .then((found) => alive && setLinks((before) => ({ ...before, ...found })))
      .catch(() => alive && setLinks((before) => ({ ...Object.fromEntries(list.map((path) => [path, null])), ...before })));
    return () => {
      alive = false;
    };
  }, [paths, tries]);
  // A link works for an hour. Once more is enough: a photo that still doesn't open is gone.
  const again = useCallback(
    (path) => {
      if (tries > 0) {
        setLinks((before) => ({ ...before, [path]: null }));
        return;
      }
      forgetLink(path);
      setTries(1);
    },
    [tries],
  );
  return { links, again };
}
