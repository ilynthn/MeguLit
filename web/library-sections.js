// SPDX-License-Identifier: GPL-3.0-or-later
/* 库的分区：全部、游戏、小说、漫画、影视。左栏顶上一直看得见的那排切换（library-manage.js 画在哪里、记什么），
   和小说、漫画分区里「最近」那张大卡：小说是上次读到的几行，漫画是上次的跨页。影视的在 video-library.js。
   分区和筛选条件是两回事：分区是在哪一格里看，筛选在格子里再挑，所以切分区不算「在筛选」，「最近」照样画。 */
import { KINDS } from './library-items.js';
import { pageHTML } from './library-book-view.js';
import { metaLine } from './meta-line.js';

export const SECTIONS = ['all', 'games', 'novel', 'comic', 'video'];
export const SECTION_KINDS = { all: KINDS, games: ['gal', 'otome'], novel: ['novel'], comic: ['comic'], video: ['video'] };
export const inSection = (item, section) => !section || section === 'all' || (section === 'games' ? !item.isBook : !!item.isBook && item.kind === section);

/* 2027-01-02 以前左栏是多选的类型下拉，存的是筛选条件里的 kind：只选了一类的变成那个分区，游戏两类都算游戏分区，
   只选了 Galgame 或乙女的留着这个条件，别的混选停在「全部」，条件照旧看得见、能去掉 */
export function sectionFromKinds(kinds = []) {
  const only = ['novel', 'comic', 'video'].find(kind => kinds.length === 1 && kinds[0] === kind);
  if (only) return { section: only, kind: [] };
  if (kinds.length && kinds.every(kind => SECTION_KINDS.games.includes(kind))) return { section: 'games', kind: kinds.length === 1 ? [...kinds] : [] };
  return { section: 'all', kind: [...kinds] };
}

const WORDS = {
  zh: {
    label: '分区', names: { all: '全部', games: '游戏', novel: '小说', comic: '漫画', video: '影视' }, continue: '接着读', details: '详情', start: '从头开始',
    at: p => `读到 ${p}%`, page: p => `第 ${p} 页`, volume: n => `第 ${n} 卷`, none: { games: '还没有游戏', novel: '还没有小说', comic: '还没有漫画', video: '还没有影视' }, add: { games: '添加游戏', novel: '导入小说', comic: '导入漫画', video: '添加影视' }
  },
  en: {
    label: 'Section', names: { all: 'All', games: 'Games', novel: 'Novels', comic: 'Manga', video: 'Shows' }, continue: 'Keep reading', details: 'Details', start: 'At the start',
    at: p => `${p}% read`, page: p => `Page ${p}`, volume: n => `Vol. ${n}`, none: { games: 'No games yet', novel: 'No novels yet', comic: 'No manga yet', video: 'No shows yet' }, add: { games: 'Add a game', novel: 'Import novels', comic: 'Import manga', video: 'Add a show' }
  },
  ja: {
    label: '分類', names: { all: 'すべて', games: 'ゲーム', novel: '小説', comic: '漫画', video: '映像' }, continue: '続きを読む', details: '詳細', start: '冒頭から',
    at: p => `${p}% まで読んだ`, page: p => `${p} ページ`, volume: n => `第${n}巻`, none: { games: 'ゲームはまだありません', novel: '小説はまだありません', comic: '漫画はまだありません', video: '映像はまだありません' }, add: { games: 'ゲームを追加', novel: '小説を取り込む', comic: '漫画を取り込む', video: '映像を追加' }
  }
};
export const sectionWords = locale => WORDS[locale] || WORDS.zh;

/* 一排单选：方向键换，Tab 只停在选中的那一格 */
export function switchHTML(current, { esc, locale }) {
  const w = sectionWords(locale);
  return `<div class="lm-sections" role="radiogroup" aria-label="${esc(w.label)}">${SECTIONS.map(key => `<button type="button" role="radio" data-section="${key}" aria-checked="${key === current}" tabindex="${key === current ? 0 : -1}">${esc(w.names[key])}</button>`).join('')}</div>`;
}
/* 方向键该走到哪一格；别的键返回空 */
export function stepSection(current, key) {
  const at = SECTIONS.indexOf(current), last = SECTIONS.length - 1;
  const to = { ArrowRight: at === last ? 0 : at + 1, ArrowDown: at === last ? 0 : at + 1, ArrowLeft: at ? at - 1 : last, ArrowUp: at ? at - 1 : last, Home: 0, End: last }[key];
  return to === undefined ? '' : SECTIONS[to];
}

/* 小说、漫画分区的大卡。picture 是库自己的封面，opener 是打开这一本的属性 */
export function bookHeroHTML(book, { esc, locale, picture, opener, play, initial }) {
  const w = sectionWords(locale), comic = book.kind === 'comic', share = Math.round((book.progress || 0) * 100);
  const place = comic && book.page != null ? [book.volume?.number != null ? w.volume(book.volume.number) : '', w.page(book.page + 1)] : [share ? w.at(share) : w.start];
  return `<div class="lm-hero is-book is-reading${comic ? ' is-comic' : ''}"><button type="button" class="lm-recent is-featured is-book" ${opener} aria-label="${esc(book.title)}">${pageHTML(book, esc)}`
    + `<span class="lm-cover" data-initial="${esc(initial)}">${picture}</span>`
    + `<span class="lm-recent-body"><strong>${esc(comic && book.volume?.name || book.title)}</strong>${book.author ? `<small class="lm-recent-by">${esc(book.author)}</small>` : ''}`
    + `<span class="lm-hero-at">${metaLine(place, esc)}</span><span class="lm-meter${comic ? ' is-rtl' : ''}" aria-hidden="true"><i style="width:${share}%"></i></span></span></button>`
    + `<span class="lm-hero-acts"><button type="button" class="mg-btn-primary lm-hero-btn" data-read-book="${esc(book.bookId)}">${play}<span>${esc(w.continue)}</span></button><button type="button" class="mg-btn lm-hero-btn" ${opener}>${esc(w.details)}</button></span></div>`;
}
