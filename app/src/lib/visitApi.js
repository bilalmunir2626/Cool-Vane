// Start, finish, photos and signature in Supabase (supabase/15_technician_view_and_alerts.sql).
// The photos are private files: the app asks for links that work for an hour.
import { personalMap } from './memory.js';
import { supabase } from './supabase.js';

const BUCKET = 'job-photos';
const LONGEST_SIDE = 1600; // sharp enough to read a label, and about 300 KB
const LINK_SECONDS = 3600;

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

/** step: start | undo | finish | reopen. Returns the technician's jobs as they are now. */
export const jobStep = (jobId, step, data = {}) => call('my_job', { p_job_id: jobId, p_step: step, p_data: data });

/** What the office sees: { visit, photos }. */
export async function fetchVisit(jobId) {
  const [visit, photos] = await Promise.all([
    supabase.from('job_visits').select('started_at, finished_at, note, signed_by, signature').eq('job_id', jobId).maybeSingle(),
    supabase.from('job_photos').select('id, path').eq('job_id', jobId).order('created_at').order('id'),
  ]);
  if (visit.error || photos.error) throw visit.error || photos.error;
  return { visit: visit.data, photos: photos.data };
}

// ---------- Photos ----------
function refusal(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

async function readPicture(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) throw new Error('empty');
    return img;
  } catch {
    throw refusal('photo_unreadable');
  } finally {
    // The picture is kept by the browser until it was drawn.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/** A photo of any size from a phone, as a small jpg. The place where it was taken is not in it any more. */
export async function preparePhoto(file) {
  const img = await readPicture(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw refusal('photo_unreadable');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  canvas.width = 0; // gives the memory back at once: phones have little of it
  if (!blob) throw refusal('photo_unreadable');
  return blob;
}

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return [...b].map((x, i) => `${[4, 6, 8, 10].includes(i) ? '-' : ''}${x.toString(16).padStart(2, '0')}`).join('');
}

/** Where a new photo is kept. */
export const photoPath = (companyId, jobId) => `${companyId}/${jobId}/${newId()}.jpg`;

/**
 * Sends one photo (from preparePhoto) and puts it with the job. Returns { id, path }.
 * After a lost answer it can be called again with the same path: it is never there twice.
 */
export async function addPhoto(path, blob) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
  if (error && !/already exists/i.test(error.message)) throw error;
  try {
    return await call('job_photo_add', { p_path: path });
  } catch (err) {
    // A clear "no" (too many, not their job any more): the file goes too. No answer at all: it may be saved, so it stays.
    if (err.code) await removeFiles([path]);
    throw err;
  }
}

export async function removeFiles(paths) {
  if (paths.length > 0) await supabase.storage.from(BUCKET).remove(paths).catch(() => {});
}

export async function removePhoto(photo) {
  const path = await call('job_photo_remove', { p_photo_id: photo.id });
  if (path) await removeFiles([path]);
}

/** The files of a job that is about to be deleted. An empty list when there are none, or when this can't be read. */
export async function photoPaths(jobId) {
  const { data, error } = await supabase.from('job_photos').select('path').eq('job_id', jobId);
  return error ? [] : data.map((p) => p.path);
}

const links = personalMap(); // path -> { url, until }
/** A photo that was just sent is on this phone already: shown from here, not loaded again. */
export const rememberLink = (path, url) => links.set(path, { url, until: Infinity });
export const forgetLink = (path) => links.delete(path);

/** { path: link } for these photos. A photo without a link can't be opened (any more). */
export async function photoLinks(paths) {
  const now = Date.now();
  const missing = paths.filter((path) => !(links.get(path)?.until > now));
  if (missing.length > 0) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(missing, LINK_SECONDS);
    if (error) throw error;
    for (const row of data) if (row.signedUrl) links.set(row.path, { url: row.signedUrl, until: now + (LINK_SECONDS - 600) * 1000 });
  }
  return Object.fromEntries(paths.map((path) => [path, links.get(path)?.url ?? null]));
}
