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
  put: (book, page, blob) => savedImages('readwrite', store => store.put({ book, page, blob })),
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
  const urls = [];
  let active = true;
  async function load() {
    try {
      const images = await pdfFavorites.list(id);
      if (!active || !section.isConnected) return;
      const rows = document.createDocumentFragment();
      for (const { page, blob } of images) {
        if (!Number.isSafeInteger(page) || page < 1) continue;
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        if (blob instanceof Blob) {
          const image = document.createElement('img');
          image.src = URL.createObjectURL(blob);
          urls.push(image.src);
          image.alt = '';
          image.loading = 'lazy';
          image.decoding = 'async';
          button.append(image);
        }
        const label = document.createElement('span');
        label.textContent = t.page(page);
        button.append(label);
        button.onclick = () => openPage(page);
        row.append(button);
        rows.append(row);
      }
      note.hidden = rows.childElementCount > 0;
      note.textContent = t.empty;
      list.append(rows);
    } catch {
      if (active && section.isConnected) note.textContent = t.failed;
    } finally {
      if (active) section.removeAttribute('aria-busy');
    }
  }
  void load();
  return () => {
    active = false;
    for (const url of urls) URL.revokeObjectURL(url);
  };
}
