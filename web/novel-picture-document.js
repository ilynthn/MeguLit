// SPDX-License-Identifier: GPL-3.0-or-later

// The comic reader uses the same canvas for display, OCR, word lookup and saved pages.
export async function openPictureDocument(api, id) {
  const { count } = await api('novel_picture_page', { id });
  const cache = new Map();
  let closed = false;
  async function load(number) {
    const { mime, data } = await api('novel_picture_page', { id, page: number });
    if (closed) throw new DOMException('Closed', 'AbortError');
    const image = new Image();
    image.src = 'data:' + mime + ';base64,' + data;
    await image.decode();
    return {
      getViewport: ({ scale }) => ({ width: image.naturalWidth * scale, height: image.naturalHeight * scale, scale }),
      getTextContent: async () => ({ items: [], styles: {} }),
      render({ canvas, canvasContext }) {
        const promise = Promise.resolve().then(() => {
          if (closed || cancelled) return;
          canvasContext.fillStyle = 'white';
          canvasContext.fillRect(0, 0, canvas.width, canvas.height);
          canvasContext.drawImage(image, 0, 0, canvas.width, canvas.height);
        });
        let cancelled = false;
        return { promise, cancel() { cancelled = true; } };
      }
    };
  }
  return { promise: Promise.resolve({ numPages: count, getPage(number) {
    const page = cache.get(number) || load(number);
    cache.delete(number);
    cache.set(number, page);
    if (cache.size > 4) cache.delete(cache.keys().next().value);
    page.catch(() => { if (cache.get(number) === page) cache.delete(number); });
    return page;
  } }), async destroy() { closed = true; cache.clear(); } };
}
