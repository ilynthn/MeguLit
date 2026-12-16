/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 the tutorial center: the 使用教程 tab of the top bar 教程 panel and the last page of the start notice.
   Search (「没有字」「Anki」), the topics by group with what has been learned and how much, and one topic at a time: an animated demo
   (web/tutorial-demo.js) beside steps that can be followed, 带我做一遍 (the spotlight tour on the real page, web/tutorial-tour.js),
   进游戏后带我走一遍 for what happens in the game (the in-game tour from that topic's step), 我学会了.
   A 「?」 beside a page or a setting (web/tutorial-help.js) opens this on its topic and step. */
import './hotkey-label.js';
import './onboarding-steps.js';
import { GROUPS, TOPICS, topicById, topicText, topicSteps, words, searchTopics } from './tutorial-catalog.js';
import { showDemo, fit } from './tutorial-demo.js';
import { startTour } from './tutorial-tour.js';
import { tutorialState, isLearned, changeTutorial, loadTutorialState, onTutorialState, bindTutorialState } from './tutorial-state.js';

const PLAY_MS = 3600;
const fill = text => globalThis.MeguLitOnboarding?.fill ? globalThis.MeguLitOnboarding.fill(text) : String(text);
const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEYS = ['menu', 'cover', 'bind', 'log'];
/* the user's hotkeys in a text become <kbd> */
const withKeys = (text, esc) => {
  const keys = KEYS.map(k => globalThis.MeguLitOnboarding?.hotkey?.(k)).filter(Boolean);
  return keys.reduce((h, k) => h.split(esc(k)).join(`<kbd>${esc(k)}</kbd>`), esc(fill(text)));
};
const hasTour = t => t.where !== 'game' && t.steps.some(s => s.at?.length);
const percent = () => Math.round(100 * TOPICS.filter(t => isLearned(t.id)).length / TOPICS.length);

function cardHTML(t, locale, esc) {
  const w = words(locale), x = topicText(t, locale), done = isLearned(t.id);
  const meta = [w.seconds.replace('{n}', t.seconds || 30), t.where === 'game' ? w.inGame : '', hasTour(t) ? '✦ ' + w.tour : ''].filter(Boolean);
  return `<button type="button" class="tut-card" data-topic="${esc(t.id)}"${done ? ' data-done' : ''}><span class="tut-card-title">${esc(fill(x.title))}</span><span class="tut-card-sum">${esc(fill(x.summary))}</span>
<span class="tut-card-meta">${meta.map(m => `<span>${esc(m)}</span>`).join('')}${done ? `<span class="tut-card-done">✓ ${esc(w.learnedDone)}</span>` : ''}</span></button>`;
}

function listHTML(locale, esc, query = '', group = '') {
  const w = words(locale);
  if (query.trim()) {
    const found = searchTopics(query, locale);
    return found.length ? `<div class="tut-cards">${found.map(t => cardHTML(t, locale, esc)).join('')}</div>` : `<p class="tut-none">${esc(w.none)}</p>`;
  }
  return GROUPS.filter(g => !group || g === group).map(g => {
    const list = TOPICS.filter(t => t.group === g);
    const n = list.filter(t => isLearned(t.id)).length;
    return `<section class="tut-group" data-group="${g}"><h3><span>${esc(w.groups[g])}</span><small>${n} / ${list.length}</small></h3><div class="tut-cards">${list.map(t => cardHTML(t, locale, esc)).join('')}</div></section>`;
  }).join('');
}

function progressHTML(locale, esc) {
  const w = words(locale), done = TOPICS.filter(t => isLearned(t.id)).length, p = percent();
  return `<span class="tut-progress-text">${esc(w.progress.replace('{done}', done).replace('{total}', TOPICS.length))}${done === TOPICS.length ? ' · ' + esc(w.allDone) : ''}</span>
<span class="tut-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i style="width:${p}%"></i></span><span class="tut-progress-pct">${p}%</span>`;
}

export function centerHTML(locale = 'zh', esc = escape) {
  const w = words(locale);
  return `<section class="tut-center" data-locale="${esc(locale)}" data-view="list">
<div class="tut-head"><label class="tut-search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4.5 4.5"/></svg><input type="search" data-tut-search placeholder="${esc(w.search)}" aria-label="${esc(w.search)}" autocomplete="off" spellcheck="false"></label>
<div class="tut-progress" data-tut-progress>${progressHTML(locale, esc)}</div></div>
<nav class="tut-chips mg-subnav-track is-minor" role="tablist">${['', ...GROUPS].map(g => `<button type="button" role="tab" data-tut-group="${g}" aria-selected="${!g}">${esc(g ? w.groups[g] : w.all)}</button>`).join('')}</nav>
<div class="tut-list" data-tut-list>${listHTML(locale, esc)}</div>
<article class="tut-topic" data-tut-topic hidden></article>
</section>`;
}

function topicHTML(t, locale, esc, step) {
  const w = words(locale), x = topicText(t, locale), done = isLearned(t.id);
  return `<button type="button" class="tut-back" data-tut-back>← ${esc(w.back)}</button>
<div class="tut-topic-grid"><figure class="tut-demo"><div class="td-stage" data-tut-stage role="img" aria-label="${esc(w.demo)}"></div>
<button type="button" class="tut-play" data-tut-play aria-label="${esc(w.pause)}" title="${esc(w.pause)}"><span aria-hidden="true"></span></button></figure>
<div class="tut-topic-text"><span class="tut-topic-kicker">✦ ${esc(w.groups[t.group])}${t.where === 'game' ? ' · ' + esc(w.inGame) : ''}</span><h3>${esc(fill(x.title))}</h3><p class="tut-topic-sum">${esc(fill(x.summary))}</p>
<ol class="tut-steps">${x.steps.map((s, i) => `<li><button type="button" data-tut-step="${i}"${i === step ? ' aria-current="step"' : ''}>${withKeys(s, esc)}</button></li>`).join('')}</ol>
<div class="tut-actions">${hasTour(t) ? `<button type="button" class="tut-btn tut-btn-go" data-tut-start>✦ ${esc(w.tour)}</button>` : ''}${t.where === 'game' ? `<button type="button" class="tut-btn${hasTour(t) ? '' : ' tut-btn-go'}" data-tut-game>${hasTour(t) ? '' : '✦ '}${esc(w.tourGame)}</button>` : ''}
<button type="button" class="tut-btn tut-learned" data-tut-learned${done ? ' data-done' : ''}>${esc(done ? '✓ ' + w.learnedDone : w.learned)}</button></div></div></div>`;
}

const live = new WeakMap();

/* draw one topic at one step; the demo plays the steps one after another until paused */
export function openTopic(root, id, step = 0) {
  const t = topicById(id);
  if (!root || !t) return false;
  const c = live.get(root) || {};
  const locale = root.dataset.locale || 'zh', pane = root.querySelector('[data-tut-topic]');
  const steps = topicSteps(t, locale), i = Math.max(0, Math.min(steps.length - 1, Number(step) || 0));
  clearInterval(c.timer);
  pane.innerHTML = topicHTML(t, locale, escape, i);
  pane.hidden = false;
  root.dataset.view = 'topic';
  root.dataset.topic = t.id;
  root.querySelector('[data-tut-list]').hidden = true;
  root.querySelector('.tut-chips').hidden = true;
  live.set(root, { ...c, topic: t.id, step: i, playing: c.playing !== false, timer: 0 });
  setStep(root, i, { scroll: step > 0 });
  play(root, live.get(root).playing);
  const scroller = root.closest('.dev-notice-scroll');
  if (scroller && !(step > 0)) scroller.scrollTop = 0;
  return true;
}

function setStep(root, i, { scroll = false } = {}) {
  const c = live.get(root), t = topicById(c?.topic);
  if (!t) return;
  const locale = root.dataset.locale || 'zh', steps = topicSteps(t, locale);
  c.step = (i + steps.length) % steps.length;
  root.dataset.step = String(c.step);
  root.querySelectorAll('[data-tut-step]').forEach(b => { if (Number(b.dataset.tutStep) === c.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  showDemo(root.querySelector('[data-tut-stage]'), steps[c.step].demo || {}, locale);
  if (scroll) root.querySelector(`[data-tut-step="${c.step}"]`)?.scrollIntoView?.({ block: 'nearest' });
}

function play(root, on) {
  const c = live.get(root);
  if (!c) return;
  clearInterval(c.timer);
  c.playing = on;
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const b = root.querySelector('[data-tut-play]'), w = words(root.dataset.locale || 'zh');
  if (b) { b.dataset.playing = on ? '1' : ''; b.title = on ? w.pause : w.play; b.setAttribute('aria-label', b.title); }
  if (on && !reduce) c.timer = setInterval(() => { if (!root.isConnected) return clearInterval(c.timer); setStep(root, c.step + 1); }, PLAY_MS);
}

function showList(root) {
  const c = live.get(root);
  if (c) clearInterval(c.timer);
  root.dataset.view = 'list';
  delete root.dataset.topic;
  root.querySelector('[data-tut-topic]').hidden = true;
  root.querySelector('[data-tut-list]').hidden = false;
  root.querySelector('.tut-chips').hidden = !!root.querySelector('[data-tut-search]').value.trim();
}

function refresh(root) {
  const locale = root.dataset.locale || 'zh', c = live.get(root) || {};
  root.querySelector('[data-tut-progress]').innerHTML = progressHTML(locale, escape);
  root.querySelector('[data-tut-list]').innerHTML = listHTML(locale, escape, root.querySelector('[data-tut-search]').value, c.group || '');
  const learned = root.querySelector('[data-tut-learned]'), t = topicById(c.topic);
  if (learned && t) { const done = isLearned(t.id), w = words(locale); learned.toggleAttribute('data-done', done); learned.textContent = done ? '✓ ' + w.learnedDone : w.learned; }
}

let deps = {};
/* api: the service call; toast: a short line; called once per page */
export function bindCenter({ api, toast } = {}) { deps = { api, toast }; bindTutorialState(api); }

export async function learn(id) { return changeTutorial({ op: 'done', id }); }

/* a topic's spotlight tour from step from; its last step marks the topic learned */
export function runTour(id, from = 0, locale = 'zh') {
  return startTour({ topic: id, from, locale,
    onStep: (topicId, index) => changeTutorial({ op: 'step', id: topicId, index }),
    onDone: topicId => { learn(topicId); deps.toast?.('✦ ' + fill(topicText(topicById(topicId), locale).title) + ' · ' + words(locale).learnedDone); } });
}

/* one root: its search, chips, cards, steps and buttons */
export function mountCenter(root, { topic = '', step = 0 } = {}) {
  if (!root || live.has(root)) { if (topic) openTopic(root, topic, step); return; }
  live.set(root, { playing: true });
  const locale = root.dataset.locale || 'zh';
  const off = onTutorialState(() => { if (!root.isConnected) return off(); refresh(root); });
  loadTutorialState().then(() => { if (root.isConnected) refresh(root); });
  const search = root.querySelector('[data-tut-search]');
  search.addEventListener('input', () => { if (root.dataset.view === 'topic') showList(root); root.querySelector('.tut-chips').hidden = !!search.value.trim(); refresh(root); });
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { const first = root.querySelector('[data-tut-list] [data-topic]'); if (first) openTopic(root, first.dataset.topic); } });
  root.addEventListener('click', e => {
    const el = e.target.closest('button');
    if (!el || !root.contains(el)) return;
    const c = live.get(root);
    if (el.dataset.topic) return openTopic(root, el.dataset.topic, tutorialState().step?.[el.dataset.topic] || 0);
    if (el.hasAttribute('data-tut-group')) {
      c.group = el.dataset.tutGroup;
      root.querySelectorAll('[data-tut-group]').forEach(b => b.setAttribute('aria-selected', String(b === el)));
      return refresh(root);
    }
    if (el.hasAttribute('data-tut-back')) return showList(root);
    if (el.hasAttribute('data-tut-step')) { play(root, false); setStep(root, Number(el.dataset.tutStep)); changeTutorial({ op: 'step', id: c.topic, index: c.step }); return; }
    if (el.hasAttribute('data-tut-play')) return play(root, !c.playing);
    if (el.hasAttribute('data-tut-learned')) {
      const id = c.topic;
      if (isLearned(id)) changeTutorial({ op: 'undone', id }); else learn(id);
      return;
    }
    if (el.hasAttribute('data-tut-game')) {
      const t = topicById(c.topic), w = words(locale);
      el.disabled = true;
      Promise.resolve(deps.api?.('onboarding_replay', { step: t?.game || '' })).then(() => deps.toast?.(w.tourGameDone)).catch(() => {}).finally(() => { el.disabled = false; });
      return;
    }
    if (el.hasAttribute('data-tut-start')) {
      const id = c.topic, from = c.step || 0, panel = root.closest('dialog');
      play(root, false);
      /* the tour lights the real page, so the panel steps aside; it comes back on that topic when the tour ends without finishing */
      panel?.close();
      runTour(id, from, locale);
    }
  });
  addEventListener('resize', () => { if (root.isConnected) { const s = root.querySelector('[data-tut-stage]'); if (s) fit(s); } });
  if (topic) openTopic(root, topic, step);
}
