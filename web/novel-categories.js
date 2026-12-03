// SPDX-License-Identifier: GPL-3.0-or-later
/* 文库分类：书架顶部的「全部 / 小说 / 漫画」和类型筛选，以及详情页的手动分类。
   分类结果由 services/novel/classification.cjs 给出，这里只按它筛选和显示。 */

const messages = {
  zh: {
    bar: '分类筛选', all: '全部', novel: '小说', comic: '漫画', genres: '类型', kind: '分类',
    auto: name => `自动（${name}）`, unknown: '未判定', saved: '分类已更新',
    sources: { anilist: '来自 AniList', bangumi: '来自 Bangumi', ndc: '来自国立国会图书馆分类', file: '按文件内容判断', manual: '手动设置' }
  },
  en: {
    bar: 'Category filters', all: 'All', novel: 'Novels', comic: 'Manga', genres: 'Genres', kind: 'Category',
    auto: name => `Automatic (${name})`, unknown: 'Undetermined', saved: 'Category updated',
    sources: { anilist: 'From AniList', bangumi: 'From Bangumi', ndc: 'From the National Diet Library classification', file: 'Judged from the file', manual: 'Set by you' }
  },
  ja: {
    bar: '分類フィルター', all: 'すべて', novel: '小説', comic: '漫画', genres: 'ジャンル', kind: '分類',
    auto: name => `自動（${name}）`, unknown: '未判定', saved: '分類を更新しました',
    sources: { anilist: 'AniList より', bangumi: 'Bangumi より', ndc: '国立国会図書館の分類より', file: 'ファイルの内容から判定', manual: '手動で設定' }
  }
};
const kinds = ['novel', 'comic'];

export const categoryMessages = locale => messages[locale] || messages.zh;
export const genreName = (labels, key, locale) => labels?.[key]?.[locale] || labels?.[key]?.zh || key;

/* 一个书架格子可能是一套合集，所以传进来的是若干本书的分类；有一本符合就留下。类型多选时要同时具备。 */
export function matchesCategory(classes, { kind = '', genres = [] } = {}) {
  return classes.some(item => (!kind || item?.kind === kind) && genres.every(genre => item?.genres?.includes(genre)));
}

/* 当前选择下各分类还剩几格：只列点了以后仍有书的类型，筛选不会走进空书架。 */
export function categoryOptions(entries, state) {
  const count = next => entries.filter(classes => matchesCategory(classes, next)).length;
  const selected = state.genres;
  const offered = new Set(entries.flat().filter(item => !state.kind || item?.kind === state.kind).flatMap(item => item?.genres || []));
  return {
    kinds: Object.fromEntries(['', ...kinds].map(kind => [kind, count({ kind, genres: [] })])),
    genres: [...offered].map(key => ({ key, selected: selected.includes(key),
      count: count({ kind: state.kind, genres: selected.includes(key) ? selected : [...selected, key] }) }))
      .filter(item => item.count || item.selected).sort((a, b) => b.count - a.count)
  };
}

export function createCategoryBar({ esc, locale, onChange }) {
  const text = categoryMessages(locale);
  const element = document.createElement('nav');
  element.className = 'nv-categories';
  element.setAttribute('aria-label', text.bar);
  element.hidden = true;
  const state = { kind: '', genres: [] };
  let entries = [];
  let labels = {};

  function draw() {
    if (state.kind && !entries.some(classes => matchesCategory(classes, { kind: state.kind }))) state.kind = '';
    if (!entries.some(classes => matchesCategory(classes, state))) state.genres = [];
    const options = categoryOptions(entries, state);
    const focused = element.contains(document.activeElement) ? document.activeElement.dataset : null;
    const scroll = element.querySelector('.nv-genres')?.scrollLeft || 0;
    element.innerHTML = `<div class="nv-kinds" role="group" aria-label="${esc(text.kind)}">${['', ...kinds].map(kind =>
      `<button type="button" class="nv-tool" data-nv-kind="${kind}" aria-pressed="${state.kind === kind}"${options.kinds[kind] ? '' : ' disabled'}>${
        esc(text[kind || 'all'])}<small>${options.kinds[kind]}</small></button>`).join('')}</div>${options.genres.length
      ? `<div class="nv-genres" role="group" aria-label="${esc(text.genres)}">${options.genres.map(genre =>
        `<button type="button" class="nv-genre" data-nv-genre="${esc(genre.key)}" aria-pressed="${genre.selected}">${esc(genreName(labels, genre.key, locale))}</button>`).join('')}</div>` : ''}`;
    const strip = element.querySelector('.nv-genres');
    if (strip) strip.scrollLeft = scroll;
    if (focused) element.querySelector(focused.nvKind !== undefined ? `[data-nv-kind="${focused.nvKind}"]`
      : `[data-nv-genre="${CSS.escape(focused.nvGenre || '')}"]`)?.focus({ preventScroll: true });
  }

  element.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.nvKind !== undefined) {
      if (state.kind === button.dataset.nvKind) return;
      state.kind = button.dataset.nvKind;
    } else {
      const key = button.dataset.nvGenre;
      state.genres = state.genres.includes(key) ? state.genres.filter(genre => genre !== key) : [...state.genres, key];
    }
    draw();
    onChange();
  });
  /* 类型排成一行横向滚动；鼠标滚轮在这一行上改成横向，书架流的翻书滚轮不受影响。 */
  element.addEventListener('wheel', event => {
    const strip = event.target.closest('.nv-genres');
    if (!strip || strip.scrollWidth <= strip.clientWidth || event.ctrlKey) return;
    event.preventDefault();
    strip.scrollLeft += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  }, { passive: false });

  return {
    element,
    update(next, genreLabels) {
      entries = next;
      labels = genreLabels || {};
      draw();
    },
    matches: classes => matchesCategory(classes, state)
  };
}

export function categoryPicker(book, locale, esc) {
  const text = categoryMessages(locale);
  const current = book.classification || {};
  return `<div class="nv-category" data-nv-category>
    <label class="nv-edition-picker"><span>${esc(text.kind)}</span><select aria-label="${esc(text.kind)}" data-nv-category-kind></select></label>
    <p class="nv-category-note" data-nv-category-note role="status"></p>
    ${current.genres?.length ? `<p class="nv-category-genres">${current.genres.map(key =>
      `<span>${esc(genreName(book.genreLabels, key, locale))}</span>`).join('')}</p>` : ''}
  </div>`;
}

export function bindBookCategory(view, { book, api, locale, toast, onChange }) {
  const text = categoryMessages(locale);
  const select = view.querySelector('[data-nv-category-kind]');
  const note = view.querySelector('[data-nv-category-note]');
  if (!select) return;
  function draw(current) {
    /* 「自动」后面写的是不手动改时会归到哪一类。 */
    const automatic = current.manual ? '' : current.kind;
    select.replaceChildren(...[['', automatic ? text.auto(text[automatic]) : text.auto(text.unknown)], ...kinds.map(kind => [kind, text[kind]])]
      .map(([value, label]) => new Option(label, value, false, value === (current.manual || ''))));
    note.textContent = text.sources[current.source] || '';
  }
  draw(book.classification || {});
  select.addEventListener('change', async () => {
    select.disabled = true;
    try {
      const saved = (await api('novel_category_save', { id: book.id, kind: select.value })).classification;
      book.classification = saved;
      if (!view.isConnected) return;
      draw(saved);
      toast(text.saved);
      onChange();
    } catch (error) {
      if (!view.isConnected) return;
      draw(book.classification || {});
      toast(String(error?.message || error));
    } finally { select.disabled = false; }
  });
}
