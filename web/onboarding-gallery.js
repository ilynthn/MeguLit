/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-11-27 the 新手引导 as an illustrated page: the same steps, pictures and words as the in-game tour
   (web/onboarding-steps.js), paged with 上一步 / 下一步 and dots. It heads the tutorial in the top bar 教程 panel and in the
   start notice; 进游戏后再带我走一遍 asks the service to run the in-game tour again (now if a game is on, else next launch).
   2026-12-05 chapters: 游戏里 (the in-game steps), 书架, 书库与网盘 (the main window's own pages); the top bar opens the
   chapter of the page the user is on. Every picture is a 960x540 screenshot of the real interface (tools/onboarding-shots.cjs). */
import './hotkey-label.js';
import './onboarding-steps.js';

const O = () => globalThis.MeguLitOnboarding;
const IMG = (name, locale) => new URL(`./assets/onboarding/${O().image(name, locale)}`, import.meta.url).href;
let replayApi = null, replayToast = null;
const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const withKeys = (text, esc) => ['menu', 'cover'].map(k => O().hotkey(k)).filter(Boolean).reduce((h, k) => h.split(esc(k)).join(`<kbd>${esc(k)}</kbd>`), esc(text));
const dots = (pages, esc) => pages.map((p, i) => `<button type="button" data-tour-dot="${i}" aria-label="${esc(p.title)}"${i ? '' : ' aria-current="step"'}></button>`).join('');

export function galleryHTML(locale, esc) {
  if (!O()) return '';
  const o = O(), w = o.words(locale), pages = o.chapter(locale, 'game'), p = pages[0];
  return `<section class="tour-gallery" data-chapter="game" data-step="${p.id}" data-index="0" data-locale="${esc(locale)}" aria-roledescription="carousel">
<nav class="tour-gallery-chapters" role="tablist">${o.CHAPTERS.map(id => `<button type="button" role="tab" data-tour-chapter="${id}" aria-selected="${id === 'game'}">${esc(w.chapters[id])}</button>`).join('')}</nav>
<figure class="tour-gallery-shot"><button type="button" data-tour-zoom aria-label="${esc(w.zoom)}" title="${esc(w.zoom)}"><img src="${IMG(p.image, locale)}" alt="" decoding="async"></button></figure>
<div class="tour-gallery-text"><span class="tour-gallery-kicker">✦ ${esc(w.kicker)}</span><h3 class="tour-gallery-title">${esc(p.title)}</h3><p class="tour-gallery-body">${withKeys(p.body, esc)}</p></div>
<div class="tour-gallery-bar"><button type="button" class="secondary" data-tour-prev hidden>${esc(w.prev)}</button>
<div class="tour-gallery-dots">${dots(pages, esc)}</div>
<button type="button" class="primary" data-tour-next>${esc(w.next)}</button></div>
<button type="button" class="tour-gallery-replay" data-tour-replay>${esc(w.replay)}</button>
</section>`;
}

function show(root, i, chapter = root.dataset.chapter || 'game') {
  const o = O(), locale = root.dataset.locale || 'zh', w = o.words(locale);
  if (!o.CHAPTERS.includes(chapter)) chapter = 'game';
  const pages = o.chapter(locale, chapter), n = pages.length;
  i = Math.max(0, Math.min(n - 1, i));
  const p = pages[i];
  if (root.dataset.chapter !== chapter || root.querySelectorAll('[data-tour-dot]').length !== n) root.querySelector('.tour-gallery-dots').innerHTML = dots(pages, escape);
  root.dataset.chapter = chapter; root.dataset.step = p.id; root.dataset.index = String(i);
  root.querySelectorAll('[data-tour-chapter]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tourChapter === chapter)));
  root.querySelector('.tour-gallery-shot img').src = IMG(p.image, locale);
  root.querySelector('.tour-gallery-title').textContent = p.title;
  root.querySelector('.tour-gallery-body').innerHTML = withKeys(p.body, escape);
  root.querySelectorAll('[data-tour-dot]').forEach((d, k) => { if (k === i) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current'); });
  root.querySelector('[data-tour-prev]').hidden = i === 0;
  /* the last page of a chapter leads into the next chapter; only the very last page closes */
  const last = i === n - 1, end = last && chapter === o.CHAPTERS[o.CHAPTERS.length - 1];
  const next = root.querySelector('[data-tour-next]'); next.textContent = end ? w.finish : w.next; next.dataset.last = end ? '1' : '';
  /* 进游戏后再带我走一遍 belongs to the in-game chapter */
  root.querySelector('[data-tour-replay]').hidden = chapter !== 'game';
}

/* the chapter a panel opens on (the top bar opens the one for the page the user is on) */
export function showChapter(root, chapter) { if (root && O()) show(root, 0, chapter); }

/* one delegated listener for every gallery the panels draw */
globalThis.document?.addEventListener('click', e => {
  const t = e.target.closest?.('.tour-gallery [data-tour-zoom],.tour-gallery [data-tour-prev],.tour-gallery [data-tour-next],.tour-gallery [data-tour-dot],.tour-gallery [data-tour-replay],.tour-gallery [data-tour-chapter]');
  if (!t) return;
  const root = t.closest('.tour-gallery'), i = Number(root.dataset.index) || 0, o = O();
  /* the pictures are whole screens: a click shows the picture large over the panel, another click puts it back */
  if (t.hasAttribute('data-tour-zoom')) { const w = o.words(root.dataset.locale || 'zh'), on = !t.hasAttribute('data-zoomed'); t.toggleAttribute('data-zoomed', on); t.title = on ? w.zoomOut : w.zoom; t.setAttribute('aria-label', t.title); return; }
  if (t.hasAttribute('data-tour-replay')) {
    const w = o.words(root.dataset.locale || 'zh');
    t.disabled = true;
    Promise.resolve(replayApi?.('onboarding_replay')).then(() => replayToast?.(w.replayDone)).catch(() => {}).finally(() => { t.disabled = false; });
    return;
  }
  if (t.hasAttribute('data-tour-chapter')) { show(root, 0, t.dataset.tourChapter); return; }
  if (t.hasAttribute('data-tour-next') && t.dataset.last) { const d = root.closest('dialog'); if (d) d.close(); else show(root, 0, 'game'); return; }
  if (t.hasAttribute('data-tour-dot')) { show(root, Number(t.dataset.tourDot)); return; }
  const chapters = o.CHAPTERS, c = chapters.indexOf(root.dataset.chapter), n = o.chapter(root.dataset.locale || 'zh', root.dataset.chapter).length;
  if (t.hasAttribute('data-tour-next')) { if (i === n - 1) show(root, 0, chapters[c + 1]); else show(root, i + 1); return; }
  if (i === 0 && c > 0) { const before = chapters[c - 1]; show(root, o.chapter(root.dataset.locale || 'zh', before).length - 1, before); } else show(root, i - 1);
});
globalThis.document?.addEventListener('keydown', e => {
  const root = e.target.closest?.('.tour-gallery');
  /* Escape closes a large picture first, not the whole panel */
  const zoomed = root?.querySelector('[data-tour-zoom][data-zoomed]');
  if (zoomed && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zoomed.click(); return; }
  if (!root || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  show(root, (Number(root.dataset.index) || 0) + (e.key === 'ArrowRight' ? 1 : -1));
});

export function bindGallery({ api, toast }) { replayApi = api; replayToast = toast; }
