/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 help where the question comes up (owner: 好多人都不会用):
   - a small 「?」 beside each page's own controls and beside the settings that people ask about; it opens the tutorial on the topic
     and step that explain them (web/tutorial-center.js);
   - the first time a page is opened: one quiet line 「第一次来「书架」？要不要看 30 秒引导？」 with 带我看 / 以后再说 / 不再提示, once per page,
     never again after 不再提示 (services/tutorial-progress.cjs keeps it).
   The pages themselves are not changed: the places are found here (ANCHORS) and the 「?」 is put next to them, so a page that is
   redrawn gets it back. A page can also ask for one itself with data-tour-help="topic:step" on any element. */
import { topicById, topicText, words } from './tutorial-catalog.js';
import { tutorialState, loadTutorialState, changeTutorial, isLearned } from './tutorial-state.js';
import { tourState } from './tutorial-tour.js';

/* where: elements to put the 「?」 after (or into, with into: a title keeps its line and its text, the 「?」 has no text of its own); label: only the one whose own text is this; topic: [topic, step] or a function of the element */
const L = (zh, en, ja) => ({ zh, en, ja });
const LEARN_TOPIC = { review: 'anki-review', kana: 'kana', grammar: 'grammar', words: 'words', sentences: 'sentences', readwords: 'words', dictionary: 'lookup-window', trash: 'wordbook', statistics: 'level' };
const SECTION_TOPIC = { text: ['text-style', 0], embedding: ['hide-original', 0], position: ['calibrate', 0], panels: ['capsule', 2], hotkeys: ['hotkey-conflict', 1], translation: ['cloud-translate', 0],
  dictionary: ['click-lookup', 0], lookup: ['lookup-window', 0], speech: ['sentences', 2], study: ['anki-review', 0], anki: ['anki-connect', 0], library: ['add-local', 4], 'novel-sources': ['shelf-search', 1], data: ['per-game', 3], general: ['capsule', 0] };
export const ANCHORS = [
  /* 2026-12-14 (owner: 「?」夹在按钮之间很丑): the shelf toolbar has no 「?」; its first-visit prompt still offers the tour */
  { route: 'learning', where: 'main .tabs', into: true, topic: () => { const tab = document.querySelector('main .tabs [data-tab][aria-selected=true],main .tabs [data-tab][aria-current],main .tabs [data-tab].active')?.dataset.tab; return [LEARN_TOPIC[tab] || 'words', 0]; } },
  { route: 'settings', where: 'main .sc-page-head .sc-page-title', into: true, topic: el => SECTION_TOPIC[el.closest('[data-page-head]')?.dataset.pageHead] || null },
  { route: 'settings', where: 'main .local-models .panel-title', into: true, topic: ['local-model', 2] },
  { route: 'settings', where: 'main .key-panel .panel-title', into: true, topic: ['cloud-translate', 2] },
  { route: 'tools', where: 'main .tools-title', topic: ['no-japanese', 3] },
  { route: 'statistics', where: 'main .tabs', into: true, topic: ['level', 0] },
];

/* pages that ask once whether to take the tour; the topic is the one the tour runs */
export const FIRST_VISIT = { library: 'add-local', novel: 'shelf-search', learning: 'kana', settings: 'cloud-translate', game: 'launch' };

let ctx = { locale: 'zh', open: null, route: () => ({}) };
const loc = () => (typeof ctx.locale === 'function' ? ctx.locale() : ctx.locale) || 'zh';

function button(topic, step) {
  const w = words(loc()), t = topicById(topic), b = document.createElement('button');
  b.type = 'button';
  b.className = 'tut-help';
  b.dataset.tutHelp = topic + ':' + step;
  const title = t ? topicText(t, loc()).title : '';
  b.title = w.help + (title ? ' · ' + (globalThis.MeguLitOnboarding?.fill?.(title) || title) : '');
  b.setAttribute('aria-label', b.title);
  /* the 「?」 is drawn by tutorial.css, so a title it sits in still reads as just its name (textContent, tests, copy) */
  return b;
}

/* put a 「?」 beside every anchor on the page now; one per element, refreshed when the topic for it changes (a learning tab) */
export function decorate(root = document) {
  const now = ctx.route() || {};
  for (const a of ANCHORS) {
    if (a.route && a.route !== now.route) continue;
    let list;
    try { list = [...root.querySelectorAll(a.where)]; } catch { continue; }
    const label = a.label ? (a.label[loc()] || a.label.zh) : '';
    /* the element's own text, without a 「?」 already put in it */
    if (label) list = list.filter(el => !el.querySelector(':scope > :not(.tut-help)') && [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() === label);
    for (const el of list) {
      const pick = typeof a.topic === 'function' ? a.topic(el) : a.topic;
      if (!pick || !topicById(pick[0])) continue;
      const want = pick[0] + ':' + (pick[1] || 0);
      const have = a.into ? el.querySelector(':scope > .tut-help') : el.nextElementSibling?.classList.contains('tut-help') ? el.nextElementSibling : null;
      if (have) { if (have.dataset.tutHelp !== want) have.replaceWith(button(pick[0], pick[1] || 0)); continue; }
      const b = button(pick[0], pick[1] || 0);
      if (a.into) el.append(b); else el.after(b);
    }
  }
  /* a page's own request */
  for (const el of root.querySelectorAll('[data-tour-help]')) {
    if (el.nextElementSibling?.classList.contains('tut-help')) continue;
    const [topic, step] = String(el.dataset.tourHelp).split(':');
    if (topicById(topic)) el.after(button(topic, Number(step) || 0));
  }
}

let asking = null;
/* the first visit of a page: one line, once */
/* a film fills the window: nothing may lie on its progress bar and buttons */
const watching = () => !!document.querySelector('body > .vp');
/* something else is asking the user now (a dialog, the learning level picker), or a film is on: the question waits for it, on the same page */
const busy = () => watching() || !!document.querySelector('dialog[open],[aria-modal="true"],.lv-backdrop');
export async function firstVisit(route, tries = 0) {
  const topic = FIRST_VISIT[route];
  if (!topic || asking?.isConnected) return;
  if (busy()) { if (tries < 40) setTimeout(() => { if ((ctx.route() || {}).route === route) firstVisit(route, tries + 1); }, 1500); return; }
  await loadTutorialState();
  const s = tutorialState();
  if (s.quiet || s.asked[route] || isLearned(topic) || tourState()) return;
  if (busy()) return void firstVisit(route, tries);
  changeTutorial({ op: 'asked', id: route });
  const w = words(loc()), page = ({ zh: { library: '库', novel: '小说', learning: '学习', settings: '设置', game: '作品页' }, en: { library: 'Library', novel: 'Novels', learning: 'Learn', settings: 'Settings', game: 'the game page' }, ja: { library: 'ライブラリ', novel: '小説', learning: '学習', settings: '設定', game: '作品ページ' } }[loc()] || {})[route] || '';
  const box = document.createElement('aside');
  box.className = 'tut-ask';
  box.setAttribute('role', 'status');
  box.dataset.route = route;
  box.innerHTML = `<p>${w.ask.replace('{page}', page).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</p><div><button type="button" class="tut-ask-go" data-ask="go">✦ ${w.askGo}</button><button type="button" data-ask="later">${w.askLater}</button><button type="button" data-ask="never">${w.askNever}</button></div>`;
  asking = box;
  document.body.append(box);
  const close = () => { box.classList.add('tut-ask-out'); setTimeout(() => box.remove(), 220); asking = null; };
  const timer = setTimeout(close, 15000);
  box.addEventListener('click', e => {
    const what = e.target.closest('[data-ask]')?.dataset.ask;
    if (!what) return;
    clearTimeout(timer);
    close();
    if (what === 'never') changeTutorial({ op: 'quiet', value: true });
    if (what === 'go') ctx.tour?.(topic);
  });
}

/* open: (topic, step) opens the tutorial there; tour: topic starts its spotlight tour; route: () => {route, tab} of the page shown */
export function bindHelp({ locale = 'zh', open, tour, route }) {
  ctx = { locale, open, tour, route: route || (() => globalThis.__megulitRoute?.() || {}) };
  document.addEventListener('click', e => {
    const b = e.target.closest?.('.tut-help');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const [topic, step] = b.dataset.tutHelp.split(':');
    ctx.open?.(topic, Number(step) || 0);
  }, true);
  /* a page redrawn often (a timer, an animation) is looked at no more than four times a second */
  let queued = 0;
  const later = () => { if (asking && watching()) { asking.remove(); asking = null; } if (queued) return; queued = setTimeout(() => { queued = 0; decorate(); }, 250); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  addEventListener('megulit-route', e => { later(); setTimeout(() => firstVisit(e.detail?.route), 900); });
  later();
}
