// Company logo for invoices: which files are accepted, and how big the saved picture is.
// The picture is shrunk in the browser before upload, so invoices load fast and print sharp.

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const LOGO_MAX_INPUT = 10 * 1024 * 1024; // the file the person picks: up to 10 MB
export const LOGO_MAX_SAVED = 1024 * 1024; // what is stored (the storage bucket allows 1 MB)
export const LOGO_BOX = { width: 800, height: 320 }; // largest saved size, in pixels

/** null when the picked file can be used, else the translation key of the problem. */
export function checkLogoFile(file) {
  if (!file) return 'invoices.logo.pickFile';
  if (!LOGO_TYPES.includes(file.type)) return 'invoices.logo.wrongType';
  if (file.size > LOGO_MAX_INPUT) return 'invoices.logo.tooBig';
  return null;
}

/** Size that fits inside the box, keeping the shape. Small pictures are not blown up. */
export function fitSize(width, height, box = LOGO_BOX) {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, box.width / width, box.height / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** File ending for a picture type. */
export function logoExt(type) {
  return { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[type] || 'png';
}

/** Where the logo is stored: inside the company's own folder, with a new name each time (no stale copies). */
export function logoPath(companyId, type, now = Date.now()) {
  return `${companyId}/logo-${now}.${logoExt(type)}`;
}

/**
 * Shrinks the picture to fit LOGO_BOX and keeps transparent backgrounds.
 * Returns a Blob (WebP where the browser can make it, else PNG).
 */
export async function prepareLogo(file) {
  const bitmap = await loadImage(file);
  const { width, height } = fitSize(bitmap.width, bitmap.height);
  if (!width) throw new Error('invoices.logo.unreadable');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const toBlob = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  let blob = await toBlob('image/webp', 0.92);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/png');
  if (!blob) throw new Error('invoices.logo.unreadable');
  if (blob.size > LOGO_MAX_SAVED) throw new Error('invoices.logo.tooBig');
  return blob;
}

async function loadImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      throw new Error('invoices.logo.unreadable');
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('invoices.logo.unreadable');
  } finally {
    URL.revokeObjectURL(url);
  }
}
