// SPDX-License-Identifier: GPL-3.0-or-later
/* Keep the source intact. Smartcrop chooses a window on a small copy, then CSS shows that
   window on the original. A cross-origin image that cannot be read still displays normally. */
export async function positionCover(image, width, height) {
  if (!image.naturalWidth || !image.naturalHeight || !width || !height) return;
  const scale = Math.min(1, 384 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  if (Math.min(canvas.width, canvas.height) < 16) return;
  try {
    await import('./vendor/smartcrop/smartcrop.js');
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const { topCrop:c } = await window.smartcrop.crop(canvas, { width, height, minScale:1, prescale:false });
    const percent = (at, space) => space > 1 ? Math.max(0, Math.min(100, Math.round(100 * at / space))) : 50;
    image.style.objectPosition = percent(c.x, canvas.width - c.width) + '% ' + percent(c.y, canvas.height - c.height) + '%';
  } catch { /* keep the CSS default */ }
}

const uri = asset => asset?.data && /^image\/(jpeg|png|webp)$/.test(asset.mime) ? 'data:' + asset.mime + ';base64,' + asset.data : '';

/* The detail service knows the game id and the local client cache. A not-yet-installed game can use its exact title for local Seed matching. */
export function libraryArt(api) {
  const requests = new Map();
  return (id, format, title) => {
    const key = format + ':' + (id ? 'id:' + id : 'title:' + title);
    if (!requests.has(key)) {
      if (requests.size >= 32) requests.delete(requests.keys().next().value);
      requests.set(key, api('detail_banner', id ? { id, format } : { title, format }).then(a => ({ src:uri(a), logo:uri(a?.logo) })).catch(() => null));
    }
    return requests.get(key);
  };
}
