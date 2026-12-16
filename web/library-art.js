// SPDX-License-Identifier: GPL-3.0-or-later
/* Keep the source intact. Smartcrop chooses a window on a small copy, then CSS shows that
   window on the original. A cross-origin image that cannot be read still displays normally. */
export async function positionCover(image, width, height, illustrated = false) {
  if (!image.naturalWidth || !image.naturalHeight || !width || !height) return;
  const scale = Math.min(1, 384 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  if (Math.min(canvas.width, canvas.height) < 16) return;
  try {
    await import('./vendor/smartcrop/smartcrop.js');
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    // Avoid mastheads and volume numbers at the top of a jacket. On a pale
    // jacket with dark printing through the middle, try the clear top strip.
    if (illustrated && canvas.height > canvas.width && width > 2*height) {
      const {width:w,height:h} = canvas;
      const band = Math.max(1,Math.round(w*height/width));
      const contrast = y => {
        const p = canvas.getContext('2d').getImageData(0,y,w,band).data;
        let paper = 0, dark = 0;
        for (let i=0; i<p.length; i+=4) {
          const light = p[i]+p[i+1]+p[i+2];
          if (light > 670) paper++;
          if (light < 200) dark++;
        }
        return {paper:paper/(w*band),dark:dark/(w*band)};
      };
      const middle = contrast(Math.round((h-band)/2));
      const clearTop = middle.paper > .23 && middle.dark > .06 && contrast(0).dark < middle.dark/3;
      image.style.objectPosition = clearTop ? '50% 1%' : '50% 48%';
      return;
    }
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
      requests.set(key, api('detail_banner', id ? { id, format } : { title, format }).then(a => ({ src:uri(a), logo:uri(a?.logo), independent:!!a?.logo && a.source !== 'steam' })).catch(() => null));
    }
    return requests.get(key);
  };
}

// Keep the cached original untouched. Trim only a transparent or uniformly white
// margin. Recover ink coverage from the light backdrop to avoid JPEG halos.
export async function prepareTitleMark(mark) {
  const w = mark.naturalWidth, h = mark.naturalHeight;
  if (w < 120 || h < 24 || w*h > 4000000) return false;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(mark,0,0);
  const pixels = ctx.getImageData(0,0,w,h), p = pixels.data;
  let clear = 0, white = 0;
  const light = i => Math.min(p[i],p[i+1],p[i+2]);
  for (let i = 0; i < p.length; i += 4) {
    if (p[i+3] < 16) clear++;
    else if (light(i) >= 241) white++;
  }
  const matte = clear < w*h*.05;
  if (matte && white < w*h*.55) return false;
  let left = w, top = h, right = 0, bottom = 0, ink = 0;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      if (matte) {
        const alpha = 255-light(i);
        p[i+3] = alpha < 22 ? 0 : alpha;
        if (p[i+3]) for (let k = i; k < i+3; k++) p[k] = 255-(255-p[k])*255/alpha;
      }
      if (p[i+3] < 64) continue;
      ink++;
      left = Math.min(left,x);
      right = Math.max(right,x);
      top = Math.min(top,y);
      bottom = Math.max(bottom,y);
    }
  }
  const width = right-left+1, height = bottom-top+1;
  if (ink < 200 || width < 120 || height < 18 || width/height < 1.15 || width/height > 14 || ink > width*height*.92) return false;
  canvas.width = width;
  canvas.height = height;
  ctx.putImageData(pixels,-left,-top);
  mark.src = canvas.toDataURL();
  await mark.decode();
  return true;
}
