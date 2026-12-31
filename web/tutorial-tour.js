/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 the spotlight tour in the main window (owner: 互动性 非常重要): the screen dims, the real control of the step is lit and a
   bubble beside it says what to do. A step that asks for a click (act: 'click') goes on only once the lit control has been clicked;
   上一步 goes back, 跳过 ends it, the last step's 完成 marks the topic learned. The steps, their controls and words come from
   web/tutorial-catalog.js; nothing here knows a topic.
   The tour is drawn as a manual popover so it sits in the top layer above an open dialog. A modal dialog makes everything outside it
   inert, so while one is open the bubble's buttons are answered from the document by where the pointer is. */
import { topicById, topicSteps, topicText, words, stepLabel } from './tutorial-catalog.js';

const GAP = 14, MARGIN = 12, PAD = 6;
let cur = null;

/* where the bubble goes: beside the lit control and never over it, inside the window; below or above first (whichever has more
   room), then right, then left; a control as large as the window gets the bubble in its lower right corner */
export function placeBubble(target, bubble, view, gap = GAP) {
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), x));
  const fit = (left, top) => ({ left: clamp(left, MARGIN, view.width - bubble.width - MARGIN), top: clamp(top, MARGIN, view.height - bubble.height - MARGIN) });
  if (!target) return { ...fit((view.width - bubble.width) / 2, (view.height - bubble.height) / 2), side: 'center' };
  const t = target, cx = t.left + t.width / 2, cy = t.top + t.height / 2;
  const below = ['bottom', cx - bubble.width / 2, t.top + t.height + gap], above = ['top', cx - bubble.width / 2, t.top - gap - bubble.height];
  const sides = [...(cy > view.height / 2 ? [above, below] : [below, above]), ['right', t.left + t.width + gap, cy - bubble.height / 2], ['left', t.left - gap - bubble.width, cy - bubble.height / 2]];
  const clear = b => b.left >= t.left + t.width || b.left + bubble.width <= t.left || b.top >= t.top + t.height || b.top + bubble.height <= t.top;
  for (const [side, x, y] of sides) { const b = fit(x, y); if (clear(b)) return { ...b, side }; }
  return { ...fit(t.left + t.width - bubble.width - MARGIN, t.top + t.height - bubble.height - MARGIN), side: 'inside' };
}

const visible = el => { if (!el?.isConnected) return false; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };

/* the control a step lights: the first of its selectors on screen; with a label, the smallest element inside it that carries the label */
export function findTarget(step, locale = 'zh') {
  const label = stepLabel(step, locale);
  for (const selector of step?.at || []) {
    let list;
    try { list = [...document.querySelectorAll(selector)]; } catch { continue; }
    for (const el of list) {
      if (!visible(el) || el.closest('.tut-tour')) continue;
      if (!label) return el;
      const hit = [...el.querySelectorAll('button,a,label,[role=button],[role=tab],h2,h3,summary,.select-trigger')].filter(x => visible(x) && (x.textContent || '').includes(label));
      if (hit.length) return hit.sort((a, b) => (a.textContent || '').length - (b.textContent || '').length)[0];
    }
  }
  return null;
}

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fill = text => globalThis.MeguLitOnboarding?.fill ? globalThis.MeguLitOnboarding.fill(text) : String(text);
const reduce = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const modalOpen = () => [...document.querySelectorAll('dialog[open]')].some(d => { try { return d.matches(':modal'); } catch { return false; } });

function build() {
  const root = document.createElement('div');
  root.className = 'tut-tour';
  root.setAttribute('popover', 'manual');
  root.innerHTML = `<div class="tut-shade" data-side="top"></div><div class="tut-shade" data-side="left"></div><div class="tut-shade" data-side="right"></div><div class="tut-shade" data-side="bottom"></div>
<div class="tut-ring" aria-hidden="true"></div>
<section class="tut-bubble" role="dialog" aria-live="polite"><p class="tut-kicker"></p><p class="tut-text"></p><p class="tut-hint"></p>
<div class="tut-bar"><div class="tut-dots" aria-hidden="true"></div><div class="tut-actions"><button type="button" class="tut-skip" data-tut="skip"></button><button type="button" class="tut-prev" data-tut="prev"></button><button type="button" class="tut-next" data-tut="next"></button></div></div></section>`;
  document.body.append(root);
  try { root.showPopover(); } catch { /* without popover support the tour is an ordinary fixed layer */ }
  return root;
}

/* the tour in the top layer above anything opened after it (a dialog the lit control opened) */
function onTop() {
  const root = cur?.root;
  if (!root?.showPopover) return;
  const open = [...document.querySelectorAll('dialog[open]')];
  const key = open.map(d => d.className).join('|') + open.length;
  if (key === cur.layers) return;
  cur.layers = key;
  try { root.hidePopover(); root.showPopover(); } catch {}
}

function paint() {
  if (!cur) return;
  const { root, steps, i, locale } = cur, w = words(locale), step = steps[i], last = i === steps.length - 1;
  const el = cur.target, r = el?.getBoundingClientRect(), view = { width: innerWidth, height: innerHeight };
  const hole = r ? { left: r.left - PAD, top: r.top - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 } : null;
  const [top, left, right, bottom] = root.querySelectorAll('.tut-shade');
  if (hole) {
    Object.assign(top.style, { left: '0', top: '0', width: '100%', height: Math.max(0, hole.top) + 'px' });
    Object.assign(bottom.style, { left: '0', top: hole.top + hole.height + 'px', width: '100%', height: Math.max(0, view.height - hole.top - hole.height) + 'px' });
    Object.assign(left.style, { left: '0', top: hole.top + 'px', width: Math.max(0, hole.left) + 'px', height: hole.height + 'px' });
    Object.assign(right.style, { left: hole.left + hole.width + 'px', top: hole.top + 'px', width: Math.max(0, view.width - hole.left - hole.width) + 'px', height: hole.height + 'px' });
  } else {
    Object.assign(top.style, { left: '0', top: '0', width: '100%', height: '100%' });
    for (const s of [left, right, bottom]) Object.assign(s.style, { width: '0', height: '0' });
  }
  const ring = root.querySelector('.tut-ring');
  ring.hidden = !hole;
  if (hole) Object.assign(ring.style, { left: hole.left + 'px', top: hole.top + 'px', width: hole.width + 'px', height: hole.height + 'px' });
  const bubble = root.querySelector('.tut-bubble'), size = { width: bubble.offsetWidth || 340, height: bubble.offsetHeight || 160 };
  const at = placeBubble(hole, size, view);
  Object.assign(bubble.style, { left: Math.round(at.left) + 'px', top: Math.round(at.top) + 'px' });
  bubble.dataset.side = at.side;
  root.dataset.step = String(i);
  root.dataset.target = el ? 'lit' : 'missing';
  root.dataset.waiting = cur.waiting ? '1' : '';
  const next = root.querySelector('[data-tut="next"]');
  next.hidden = cur.waiting;
  next.textContent = last ? w.finish : w.next;
  root.querySelector('[data-tut="prev"]').hidden = i === 0;
  root.querySelector('.tut-hint').textContent = cur.waiting ? w.doIt : el || cur.searching ? '' : w.missing;
}

function render() {
  const { root, steps, i, locale, title } = cur, w = words(locale);
  root.querySelector('.tut-kicker').textContent = '✦ ' + title;
  root.querySelector('.tut-text').textContent = fill(steps[i].text);
  root.querySelector('[data-tut="skip"]').textContent = w.skip;
  root.querySelector('[data-tut="prev"]').textContent = w.prev;
  root.querySelector('.tut-dots').innerHTML = steps.map((_, k) => `<span${k === i ? ' aria-current="step"' : k < i ? ' data-done' : ''}></span>`).join('');
  root.querySelector('.tut-bubble').setAttribute('aria-label', title);
}

/* the page of a step: open its route (tab), and its settings section unless the step lights that section's own button */
async function reach(step) {
  const go = globalThis.__megulitGo, now = globalThis.__megulitRoute?.() || {};
  const clicksTab = step.act === 'click' && step.tab;
  if (step.route && go && (now.route !== step.route || (step.tab && !clicksTab && now.tab !== step.tab))) {
    /* a dialog left open by an earlier step (the add-game window) is closed when the tour moves to another page */
    document.querySelectorAll('dialog[open]').forEach(d => { if (!cur?.before.has(d)) try { d.close(); } catch {} });
    await go(step.route, clicksTab ? '' : step.tab || '');
  }
  if (step.section && !(step.at || []).some(s => s.includes('data-section'))) {
    for (let k = 0; k < 30 && cur; k++) {
      const nav = document.querySelector(`[data-section="${step.section}"]`);
      if (nav) { if (!nav.matches('[aria-current],[aria-selected=true],.active,.is-active')) nav.click(); break; }
      await new Promise(r => setTimeout(r, 100));
    }
  }
}

async function show(i) {
  if (!cur) return;
  const ticket = ++cur.ticket;
  cur.i = Math.max(0, Math.min(cur.steps.length - 1, i));
  const step = cur.steps[cur.i];
  cur.target = null; cur.searching = true; cur.waiting = false; cur.clicked = false;
  render(); paint();
  cur.save?.(cur.i);
  await reach(step);
  /* the control may come a moment after the page (a list still loading, a dialog opening): looked for up to 3 seconds */
  for (let k = 0; k < 30 && cur && ticket === cur.ticket; k++) {
    cur.target = findTarget(step, cur.locale);
    if (cur.target || !step.at?.length) break;
    await new Promise(r => setTimeout(r, 100));
  }
  if (!cur || ticket !== cur.ticket) return;
  /* a dialog the tour did not find open, now in front of a control outside it, was opened by an earlier step: closed */
  if (cur.target) document.querySelectorAll('dialog[open]').forEach(d => { if (!cur.before.has(d) && !d.contains(cur.target)) try { d.close(); } catch {} });
  cur.searching = false;
  cur.waiting = step.act === 'click' && !!cur.target && !cur.target.matches(':disabled');
  cur.target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: reduce() ? 'auto' : 'smooth' });
  paint();
  cur.root.querySelector(cur.waiting ? '.tut-skip' : '.tut-next')?.focus?.({ preventScroll: true });
}

function press(what) {
  if (!cur) return;
  if (what === 'skip') return endTour({ finished: false });
  if (what === 'prev') return show(cur.i - 1);
  if (what === 'next' && !cur.waiting) {
    if (cur.i === cur.steps.length - 1) return endTour({ finished: true });
    return show(cur.i + 1);
  }
}

/* the lit control was clicked: the tour goes on once the page has answered it (a dialog opening, a section showing) */
function onClick(e) {
  if (!cur) return;
  const own = e.target.closest?.('.tut-tour');
  /* while a modal dialog is open the bubble is inert: its buttons are found by the pointer */
  if (!own && modalOpen()) {
    const b = [...cur.root.querySelectorAll('[data-tut]')].find(x => { if (x.hidden) return false; const r = x.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
    if (b) { e.preventDefault(); e.stopPropagation(); press(b.dataset.tut); return; }
    const bubble = cur.root.querySelector('.tut-bubble').getBoundingClientRect();
    if (e.clientX >= bubble.left && e.clientX <= bubble.right && e.clientY >= bubble.top && e.clientY <= bubble.bottom) { e.preventDefault(); e.stopPropagation(); return; }
  }
  if (own) { const b = e.target.closest('[data-tut]'); if (b) press(b.dataset.tut); return; }
  if (!cur.waiting) return;
  /* tick follows a menu that opened or a page that was redrawn up to 140 ms later (more on a busy machine); a click in between counts too */
  if (!cur.target?.contains(e.target)) { const now = findTarget(cur.steps[cur.i], cur.locale); if (now?.contains(e.target)) cur.target = now; }
  if (cur.target?.contains(e.target)) {
    /* A menu trigger only reveals the step's target. Let tick find that item, or the trigger again if dismissed. */
    const via = cur.steps[cur.i].via;
    if (via && cur.target.matches(via)) { cur.target = null; return; }
    cur.waiting = false; cur.clicked = true;
    const i = cur.i;
    setTimeout(() => { if (cur && cur.i === i) { if (i === cur.steps.length - 1) endTour({ finished: true }); else show(i + 1); } }, 380);
  }
}

function onKey(e) {
  if (!cur) return;
  if (e.key === 'Escape' && !modalOpen()) { e.preventDefault(); endTour({ finished: false }); return; }
  if ((e.key === 'ArrowRight' || e.key === 'Enter') && !cur.waiting && !e.target.closest?.('input,textarea,select,[contenteditable]')) {
    if (e.key === 'Enter' && e.target.closest?.('button') && !e.target.closest('.tut-tour')) return;
    e.preventDefault(); press('next');
  } else if (e.key === 'ArrowLeft' && !e.target.closest?.('input,textarea,select,[contenteditable]')) { e.preventDefault(); press('prev'); }
}

function tick() {
  if (!cur) return;
  onTop();
  const step = cur.steps[cur.i];
  if (!cur.searching && (!cur.target || !visible(cur.target))) {
    const again = findTarget(step, cur.locale);
    if (again !== cur.target) { cur.target = again; cur.waiting = !!again && step.act === 'click' && !cur.clicked && !again.matches(':disabled'); }
  }
  paint();
}

/* start a topic's tour at step from; onDone(topicId) once its last step is finished; onStep(topicId, index) as it moves */
export function startTour({ topic, from = 0, locale = 'zh', onDone, onStep, onEnd } = {}) {
  const t = typeof topic === 'string' ? topicById(topic) : topic;
  if (!t) return false;
  endTour({ finished: false, quiet: true });
  const steps = topicSteps(t, locale);
  cur = { topic: t, steps, i: 0, locale, title: fill(topicText(t, locale).title), ticket: 0, target: null, waiting: false, searching: true, layers: '',
    before: new Set(document.querySelectorAll('dialog[open]')), onDone, onEnd, save: onStep ? i => onStep(t.id, i) : null, root: build() };
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', paint);
  cur.timer = setInterval(tick, 140);
  if (!reduce()) cur.root.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
  show(from);
  return true;
}

export function endTour({ finished = false, quiet = false } = {}) {
  if (!cur) return;
  const c = cur;
  cur = null;
  clearInterval(c.timer);
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('keydown', onKey, true);
  removeEventListener('resize', paint);
  try { c.root.hidePopover?.(); } catch {}
  c.root.remove();
  if (finished) c.onDone?.(c.topic.id);
  if (!quiet) c.onEnd?.(c.topic.id, finished);
}

/* for tests and the tutorial center: what the tour shows now */
export function tourState() {
  if (!cur) return null;
  const r = cur.target?.getBoundingClientRect(), b = cur.root.querySelector('.tut-bubble').getBoundingClientRect(), ring = cur.root.querySelector('.tut-ring').getBoundingClientRect();
  return { topic: cur.topic.id, step: cur.i, waiting: cur.waiting, target: r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null,
    hole: cur.target ? { left: ring.left, top: ring.top, width: ring.width, height: ring.height } : null, bubble: { left: b.left, top: b.top, width: b.width, height: b.height }, text: cur.root.querySelector('.tut-text').textContent };
}
