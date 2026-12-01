// SPDX-License-Identifier: GPL-3.0-or-later

function savedImages(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('megulit-pdf-favorites', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('images', { keyPath: ['book', 'page'] });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('images', mode);
        const query = run(tx.objectStore('images'));
        tx.oncomplete = () => { db.close(); resolve(query.result); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      } catch (error) { db.close(); reject(error); }
    };
  });
}

export const pdfFavorites = {
  list: book => savedImages('readonly', store => store.getAll(IDBKeyRange.bound([book, 1], [book, Number.MAX_SAFE_INTEGER]))),
  put: (book, page, blob) => savedImages('readwrite', store => store.put({ book, page, blob, revision: crypto.getRandomValues(new Uint32Array(2)).join('-') })),
  remove: (book, page) => savedImages('readwrite', store => store.delete([book, page]))
};

export const pdfSavedMessages = {
  zh: { title: '收藏的页面', page: n => '第 ' + n + ' 页', empty: '还没有收藏页面', failed: '暂时无法读取收藏页面' },
  ja: { title: 'お気に入りのページ', page: n => n + ' ページ', empty: 'お気に入りのページはありません', failed: 'お気に入りのページを読み込めません' },
  en: { title: 'Saved pages', page: n => 'Page ' + n, empty: 'No saved pages yet', failed: 'Could not load saved pages' }
};

export function bindPdfSavedPages(section, { id, locale, openPage }) {
  const t = pdfSavedMessages[locale] || pdfSavedMessages.zh;
  const list = section.querySelector('[data-nv-saved-list]');
  const note = section.querySelector('[data-nv-saved-note]');
  const rows = new Map();
  let active = true;
  let request = 0;

  async function refresh() {
    const version = ++request;
    const current = () => active && version === request && section.isConnected;
    try {
      const images = await pdfFavorites.list(id);
      if (!current()) return;
      const visible = new Set();
      for (const { page, blob, revision } of images) {
        if (!Number.isSafeInteger(page) || page < 1) continue;
        visible.add(page);
        const existing = rows.get(page);
        if (existing && existing.revision === revision) continue;
        if (existing?.url) URL.revokeObjectURL(existing.url);
        const row = list.ownerDocument.createElement('li');
        const button = list.ownerDocument.createElement('button');
        button.type = 'button';
        let url;
        if (blob instanceof Blob) {
          const image = list.ownerDocument.createElement('img');
          url = URL.createObjectURL(blob);
          image.src = url;
          image.alt = '';
          image.loading = 'lazy';
          image.decoding = 'async';
          button.append(image);
        }
        const label = list.ownerDocument.createElement('span');
        label.textContent = t.page(page);
        button.append(label);
        button.onclick = () => openPage(page);
        row.append(button);
        if (existing) existing.row.replaceWith(row);
        else list.append(row);
        rows.set(page, { row, revision, url });
      }
      for (const [page, entry] of rows) {
        if (visible.has(page)) continue;
        entry.row.remove();
        if (entry.url) URL.revokeObjectURL(entry.url);
        rows.delete(page);
      }
      let position = list.firstElementChild;
      for (const page of visible) {
        const { row } = rows.get(page);
        if (row !== position) list.insertBefore(row, position);
        position = row.nextElementSibling;
      }
      note.hidden = visible.size > 0;
      note.textContent = t.empty;
    } catch {
      if (current() && !rows.size) {
        note.hidden = false;
        note.textContent = t.failed;
      }
    } finally {
      if (current()) section.removeAttribute('aria-busy');
    }
  }

  void refresh();
  const dispose = () => {
    active = false;
    for (const { url } of rows.values()) if (url) URL.revokeObjectURL(url);
    rows.clear();
  };
  dispose.refresh = refresh;
  return dispose;
}
