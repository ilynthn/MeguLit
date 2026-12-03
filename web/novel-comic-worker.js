// SPDX-License-Identifier: GPL-3.0-or-later
const MAX_SIDE = 1600;
const MAX_PAGE_BYTES = 1024 * 1024;

// The page as a JPEG the recognizer accepts: at most MAX_SIDE on its long edge and MAX_PAGE_BYTES.
self.onmessage = async ({ data: { bitmap } }) => {
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (let quality = .89; quality >= .39; quality -= .10) {
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      if (blob.size <= MAX_PAGE_BYTES) { self.postMessage({ blob }); return; }
    }
    self.postMessage({ error: 'COMIC_PAGE_TOO_LARGE' });
  } catch {
    self.postMessage({ error: 'COMIC_DETECTION_FAILED' });
  } finally {
    bitmap.close();
  }
};
