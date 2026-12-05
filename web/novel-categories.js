// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架分类：顶部的大类（全部 / 小说 / 漫画）→ 细分 → 类型、题材、连载状态，以及详情页的分类信息和手动改大类。
   分类结果和三语名称由 services/novel/classification.cjs 给出，这里只按它筛选和显示。 */

const messages = {
  zh: {
    bar: '分类筛选', all: '全部', novel: '小说', comic: '漫画', kind: '分类', sub: '细分', genres: '类型', themes: '题材', status: '状态',
    updating: '分类资料更新中', clear: '清除筛选', filter: '筛选', done: '完成', picked: '已选条件', remove: name => `移除「${name}」`, auto: name => `自动 · ${name}`, unknown: '未判定', saved: '分类已更新',
    sources: { anilist: '来自 AniList', bangumi: '来自 Bangumi', ndc: '来自国立国会图书馆分类', file: '按文件内容判断', manual: '手动设置' },
    facts: { artist: '作画', volumes: '卷数', serial: '连载', label: '书系', illustrator: '插画' },
    volumes: (count, complete) => complete ? `全 ${count} 卷` : `${count} 卷`
  },
  en: {
    bar: 'Category filters', all: 'All', novel: 'Novels', comic: 'Manga', kind: 'Category', sub: 'Subcategory', genres: 'Genres', themes: 'Themes', status: 'Status',
    updating: 'Updating categories', clear: 'Clear filters', filter: 'Filter', done: 'Done', picked: 'Selected filters', remove: name => `Remove ${name}`, auto: name => `Automatic · ${name}`, unknown: 'Undetermined', saved: 'Category updated',
    sources: { anilist: 'From AniList', bangumi: 'From Bangumi', ndc: 'From the National Diet Library classification', file: 'Judged from the file', manual: 'Set by you' },
    facts: { artist: 'Art', volumes: 'Volumes', serial: 'Serialized in', label: 'Imprint', illustrator: 'Illustration' },
    volumes: (count, complete) => complete ? `${count}, complete` : String(count)
  },
  ja: {
    bar: '分類フィルター', all: 'すべて', novel: '小説', comic: '漫画', kind: '分類', sub: '細分', genres: 'ジャンル', themes: '題材', status: '連載状況',
    updating: '分類情報を更新中', clear: '条件をクリア', filter: '絞り込み', done: '閉じる', picked: '選択中の条件', remove: name => `「${name}」を外す`, auto: name => `自動 · ${name}`, unknown: '未判定', saved: '分類を更新しました',
    sources: { anilist: 'AniList より', bangumi: 'Bangumi より', ndc: '国立国会図書館の分類より', file: 'ファイルの内容から判定', manual: '手動で設定' },
    facts: { artist: '作画', volumes: '巻数', serial: '連載', label: 'レーベル', illustrator: 'イラスト' },
    volumes: (count, complete) => complete ? `全${count}巻` : `${count}巻`
  }
};
import { createFilterBar } from './novel-filter.js';

const kinds = ['novel', 'comic'];
const emptyFacets = () => ({ sub: '', genres: [], themes: [], status: '' });

export const categoryMessages = locale => messages[locale] || messages.zh;
export const categoryName = (table, key, locale) => table?.[key]?.[locale] || table?.[key]?.zh || key;

/* 一个书架格子可能是一套合集，所以传进来的是若干本书的分类；有一本符合就留下。
   类型、题材多选时要同时具备，细分和状态各选一个。 */
export function matchesCategory(classes, { kind = '', sub = '', genres = [], themes = [], status = '' } = {}) {
  return classes.some(item => (!kind || item?.kind === kind) && (!sub || item?.sub === sub) && (!status || item?.status === status) &&
    genres.every(key => item?.genres?.includes(key)) && themes.every(key => item?.themes?.includes(key)));
}

function selectingKind(entries, state, kind) {
  if (state.kind === kind) return state;
  const next = { ...state, kind, sub: '' };
  return entries.some(classes => matchesCategory(classes, next)) ? next : { kind, ...emptyFacets() };
}

/* 每一项后面的数字是点下去以后书架会剩几格；点了会变空的不列出来。 */
export function categoryOptions(entries, state) {
  const count = next => entries.filter(classes => matchesCategory(classes, next)).length;
  const inScope = entries.flat().filter(item => item && (!state.kind || item.kind === state.kind));
  const single = field => [...new Set(inScope.map(item => item[field]).filter(Boolean))]
    .map(key => ({ key, selected: state[field] === key, count: count({ ...state, [field]: key }) }));
  const multiple = field => [...new Set(inScope.flatMap(item => item[field] || []))]
    .map(key => ({ key, selected: state[field].includes(key),
      count: count({ ...state, [field]: state[field].includes(key) ? state[field] : [...state[field], key] }) }));
  const shown = list => list.filter(item => item.count || item.selected).sort((a, b) => b.count - a.count);
  return {
    kinds: Object.fromEntries(['', ...kinds].map(kind => [kind, count(selectingKind(entries, state, kind))])),
    sub: state.kind ? shown(single('sub')) : [],
    genres: shown(multiple('genres')), themes: shown(multiple('themes')), status: shown(single('status')),
    active: Boolean(state.sub || state.status || state.genres.length || state.themes.length)
  };
}

/* 书架的分类筛选：全部 / 小说 / 漫画 是轻量分段；细分、类型、题材、状态在筛选面板里，平时不常驻。界面交给 novel-filter.js，
   返回的 toggle / segment / picked / panel 由书架页放进工具栏。 */
export function createCategoryBar({ esc, locale, onChange }) {
  const text = categoryMessages(locale);
  const state = { kind: '', ...emptyFacets() };
  let entries = [];
  let labels = {};
  let pending = false;
  const bar = createFilterBar({ esc, text, onSelect(facet, key) {
    if (facet === 'clear') Object.assign(state, emptyFacets());
    else if (facet === 'kind') {
      if (state.kind === key) return;
      Object.assign(state, selectingKind(entries, state, key));
    } else if (facet === 'sub' || facet === 'status') state[facet] = state[facet] === key ? '' : key;
    else state[facet] = state[facet].includes(key) ? state[facet].filter(item => item !== key) : [...state[facet], key];
    draw();
    onChange();
  } });

  function draw() {
    const options = categoryOptions(entries, state);
    const tables = { sub: labels.sub?.[state.kind], genres: labels.genres, themes: labels.themes, status: labels.status };
    const named = facet => item => ({ ...item, label: categoryName(tables[facet], item.key, locale) });
    bar.update({
      segment: { facet: 'kind', label: text.kind, options: ['', ...kinds].map(kind => ({ key: kind, label: text[kind || 'all'],
        count: options.kinds[kind], selected: state.kind === kind, disabled: !options.kinds[kind] })) },
      facets: ['sub', 'genres', 'themes', 'status'].map(facet => ({ facet, label: text[facet], options: options[facet].map(named(facet)) })),
      pending, active: options.active
    });
    /* 没有别的条件时「全部」的数字是确定的，更新中也照常显示 */
    if (pending && !options.active) bar.segment.querySelector('[data-nv-key=""] small')?.replaceChildren(String(options.kinds['']));
  }

  return {
    toggle: bar.toggle, segment: bar.segment, picked: bar.picked, panel: bar.panel, close: bar.close,
    get hidden() { return bar.hidden; },
    set hidden(value) { bar.hidden = value; },
    update(next, categoryLabels, updating = false) {
      entries = next;
      pending = updating;
      labels = categoryLabels || {};
      draw();
    },
    matches: classes => matchesCategory(classes, state)
  };
}

/* 详情页的分类信息：标题上方一行「漫画 › 青年 · 已完结」，标题下按大类列书目事实（漫画：作画、卷数、连载；小说：书系、插画），
   再是类型和题材标签，按钮下面是手动改大类的下拉框。版面在 novel-page.js，这里按 data-nv-category-* 填内容；没有的资料不占位。 */
const factKeys = { comic: ['artist', 'volumes', 'serial'], novel: ['label', 'illustrator', 'volumes'] };

export function bindBookCategory(view, { book, api, locale, toast, onChange }) {
  const text = categoryMessages(locale);
  const part = name => view.querySelector(`[data-nv-category-${name}]`);
  const select = part('kind');
  if (!select) return;
  const node = (tag, textContent, className = '') => Object.assign(document.createElement(tag), { textContent, className });
  function draw(current) {
    const labels = book.categoryLabels || {};
    const catalog = book.catalog || {};
    /* 「自动」后面写的是不手动改时会归到哪一类。 */
    const automatic = current.manual ? '' : current.kind;
    select.replaceChildren(...[['', automatic ? text.auto(text[automatic]) : text.auto(text.unknown)], ...kinds.map(kind => [kind, text[kind]])]
      .map(([value, label]) => new Option(label, value, false, value === (current.manual || ''))));
    part('note').textContent = text.sources[current.source] || '';
    part('lead').replaceChildren(...[
      ...(current.kind ? [node('span', text[current.kind], 'nv-category-kind')] : []),
      ...(current.sub ? [node('span', categoryName(labels.sub?.[current.kind], current.sub, locale), 'nv-category-sub')] : []),
      ...(current.status ? [node('span', categoryName(labels.status, current.status, locale), 'nv-category-status')] : [])
    ]);
    const values = { ...catalog, volumes: catalog.volumes ? text.volumes(catalog.volumes, current.status === 'finished') : '' };
    part('facts').replaceChildren(...(factKeys[current.kind] || []).filter(key => values[key]).map(key => {
      const row = node('div', '');
      row.dataset.nvFact = key;
      row.append(node('dt', text.facts[key]), node('dd', values[key]));
      return row;
    }));
    part('tags').replaceChildren(
      ...(current.genres || []).map(key => node('span', categoryName(labels.genres, key, locale), 'nv-category-genre')),
      ...(current.themes || []).map(key => node('span', categoryName(labels.themes, key, locale), 'nv-category-theme')));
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
