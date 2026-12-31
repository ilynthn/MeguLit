// SPDX-License-Identifier: GPL-3.0-or-later
/* 在网页里看：左边是用户自己填的网页，原样显示（一个贴着主窗口的浏览器窗口，desktop/src/video_web.rs），右边是从网页里读到的字幕，点词用的还是阅读层那张卡。
   网页的窗口盖在主窗口上面，所以查词卡、按钮都只在右边这一栏里。读不到字幕就照实说，画面照常看。 */
import { lookupHost, bindTextLookup } from './lookup-host.js';
import { videoWords, videoError, clock, languageName } from './video-i18n.js';

const POLL = 250, KEPT = 500, SILENT = 12000;
const LETTER = /[\p{L}\p{N}]/u;
/* 网页给的东西都不可信：网页里任何一个框架（广告也算）都能冒充字幕发过来。数只留有限的数，字只当字 */
const seconds = value => { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : 0; };
const cue = one => ({ start: seconds(one?.start), end: seconds(one?.end), text: String(one?.text ?? '').slice(0, 2000) });
const languageOf = text => /[ぁ-ヺ]/.test(text) ? 'ja' : /\p{Script=Hangul}/u.test(text) ? 'ko' : /\p{Script=Han}/u.test(text) ? 'zh' : 'en';
const X = '<svg viewBox="0 0 24 24" aria-hidden="true">', ICONS = { back: X + '<path d="m14 6-6 6 6 6"/></svg>', play: X + '<path d="M7.500 5v14l11.500-7z" fill="currentColor"/></svg>', pause: X + '<path d="M8 5.500v13M16 5.500v13" stroke-width="3.200"/></svg>', previous: X + '<path d="M18 6v12l-9-6zM6 6v12"/></svg>', next: X + '<path d="M6 6v12l9-6zM18 6v12"/></svg>', again: X + '<path d="M5 12a7 7 0 1 0 2.200-5.100M5 4v4h4"/></svg>' };
let current = null;

/* 一句一行。列表只在内容变了才重画：几千句的整集字幕每次都重画会卡 */
export async function openWeb({ invoke, locale, esc, toast, url, onClose = () => {} }) {
  current?.close();
  const w = videoWords(locale), life = new AbortController(), { signal } = life, root = document.createElement('section');
  const button = (name, label, icon) => `<button type="button" class="vp-btn" data-vw="${name}" aria-label="${esc(label)}" title="${esc(label)}">${icon}</button>`;
  root.className = 'vp vw'; root.setAttribute('aria-label', w.webPage);
  root.innerHTML = `<div class="vw-page"><p>${esc(w.opening)}</p></div><aside class="vw-side"><header data-tauri-drag-region>${button('close', w.back, ICONS.back)}<b data-tauri-drag-region></b></header>
    <div class="vw-tools">${button('previous', w.previous, ICONS.previous)}${button('toggle', w.play, ICONS.play)}${button('again', w.again, ICONS.again)}${button('next', w.next, ICONS.next)}<select aria-label="${esc(w.subtitles)}" hidden></select></div>
    <p class="vw-say" role="status">${esc(w.webWaiting)}</p><ol></ol></aside>`;
  document.body.append(root);
  const $ = selector => root.querySelector(selector), page = $('.vw-page'), rows = $('ol'), say = $('.vw-say'), select = $('select');
  let lines = [], version = -1, state = null, at = -1, held = false, looking = false, closed = false, reading = false, place = '', placing = false, seen = 0, away = false, resuming = 0, resumedAt = 0, turn = 0;
  const tell = (name, value = null) => invoke('video_web', { operation: 'tell', name, value }).catch(() => {});

  function draw(from = 0) {
    if (!from) rows.replaceChildren();
    rows.insertAdjacentHTML('beforeend', lines.slice(from).map((one, index) => `<li data-at="${from + index}"><button type="button" data-seek="${esc(String(one.start))}" aria-label="${esc(clock(one.start))}">${esc(clock(one.start))}</button><p lang="${languageOf(one.text)}">${esc(one.text)}</p></li>`).join(''));
    while (rows.children.length > KEPT * 10) rows.firstChild.remove();
  }
  function mark() {
    let now = -1;
    for (let index = lines.length - 1; index >= 0; index--) if (lines[index].start <= state.time + 0.05) { now = index; break; }
    if (now === at) return;
    rows.querySelector('.is-now')?.classList.remove('is-now'); at = now;
    const row = rows.querySelector(`[data-at="${now}"]`); row?.classList.add('is-now');
    if (row && !looking) row.scrollIntoView({ block: 'center' });
  }
  function take(next) {
    state = next;
    $('header b').textContent = next.title || '';
    if (next.state !== 'video') { say.textContent = w.webWaiting; say.hidden = false; seen = 0; return; }
    if (next.version !== version) { version = next.version; if (next.kind === 'track' || lines.length && !next.line) { lines = (Array.isArray(next.cues) ? next.cues : []).slice(0, 5000).map(cue).filter(one => one.text); at = -1; draw(); } }
    /* 画在画面上的字幕只能一句一句记下来 */
    const fresh = next.kind === 'page' && next.line ? cue({ start: next.time, end: seconds(next.time) + 5, text: next.line }) : null;
    if (fresh?.text && lines.at(-1)?.text !== fresh.text) { lines.push(fresh); draw(lines.length - 1); }
    if (!next.paused) seen += POLL;
    say.hidden = !!lines.length; say.textContent = seen > SILENT ? w.webSilent : w.webReading;
    const control = $('[data-vw=toggle]'), label = next.paused ? w.play : w.pause; if (control.title !== label) { control.innerHTML = next.paused ? ICONS.play : ICONS.pause; control.title = label; control.setAttribute('aria-label', label); }
    const tracks = Array.isArray(next.tracks) ? next.tracks.slice(0, 60) : [], choices = tracks.map((one, index) => `<option value="${esc(one.id)}">${esc([one.language && languageName(one.language, locale), one.label].filter(Boolean).filter((text, n, all) => all.indexOf(text) === n).join(' · ') || String(index + 1))}</option>`).join('');
    select.hidden = tracks.length < 2; if (select.dataset.html !== choices) { select.dataset.html = choices; select.innerHTML = choices; } if (document.activeElement !== select) select.value = next.pick;
    mark();
  }
  async function read() {
    if (closed || reading) return;
    reading = true;
    try { const next = await invoke('video_web', { operation: 'read', value: version }); if (closed) return; if (next?.state === 'closed') { close(); return; } if (next) take(next); } catch { /* 网页正在换页，下一次再读 */ } finally { reading = false; }
  }
  /* 网页的窗口跟着左边那一块走：主窗口移动、缩放、最小化都要跟 */
  function follow() {
    if (closed || placing) return;
    const box = page.getBoundingClientRect(), visible = !away && document.visibilityState === 'visible' && !document.querySelector('dialog[open]');
    const key = visible ? [box.x, box.y, box.width, box.height, screenX, screenY, devicePixelRatio].join('|') : '';
    if (key === place) return;
    placing = true;
    invoke('video_web', visible ? { operation: 'place', rect: [box.x, box.y, box.width, box.height] } : { operation: 'hide' }).then(() => { place = key; }, () => {}).finally(() => { placing = false; });
  }
  const jump = move => { const target = lines[Math.max(0, Math.min(lines.length - 1, at + move))]; if (target) { void tell('seek', target.start + 0.01); void tell('play'); } };
  const actions = { close: () => close(), previous: () => jump(-1), next: () => jump(1), again: () => jump(0), toggle: () => { held = false; resumedAt = 0; return tell(state?.paused ? 'play' : 'pause'); } };
  root.addEventListener('click', event => {
    const pressed = event.target.closest('button'); if (!pressed) return;
    if (pressed.dataset.vw) void actions[pressed.dataset.vw](); else if (pressed.dataset.seek) { void tell('seek', Number(pressed.dataset.seek)); void tell('play'); }
  }, { signal });
  select.addEventListener('change', () => { void tell('track', select.value); }, { signal });
  /* 主窗口的页面重新载入时，网页的窗口不能留在上面 */
  addEventListener('pagehide', () => close(), { signal });
  /* 页面换走了（顶栏、托盘、返回键都会换）：网页的窗口是另一个窗口，留着就盖在别的页面上，和播放页一样跟着收掉 */
  addEventListener('megulit-route', () => close(), { signal });
  /* 主窗口收进托盘：网页的窗口一起藏起来、停下，回来再摆上 */
  addEventListener('megulit-home-closed', () => { away = true; held = false; void tell('pause'); }, { signal });
  addEventListener('focus', () => { away = false; }, { signal });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close(); } }, { signal });
  /* 按在句子上就停；关掉查词卡接着放。卡片出来以前一直停着，没查成就接着放。
     开着一张卡直接点下一个词：旧卡先关，所以过一小会儿才放，按下就取消，一直停着。state 是上一次读到的，刚叫它放的那一下还写着停 */
  rows.addEventListener('pointerdown', event => { if (event.button === 0 && event.target.closest('p') && state && (held || !state.paused || Date.now() - resumedAt < 600)) { clearTimeout(resuming); held = true; void tell('pause'); } }, { signal });
  rows.addEventListener('pointerup', () => setTimeout(() => { if (held && !looking) goOn(); }, 100), { signal });
  function goOn() { clearTimeout(resuming); looking = false; if (held) { held = false; resumedAt = Date.now(); void tell('play'); } }
  const stopClosed = lookupHost.onClosed(() => { looking = false; clearTimeout(resuming); if (held) resuming = setTimeout(() => { if (!looking && !lookupHost.isOpen()) goOn(); }, 160); });
  bindTextLookup({ root: rows, signal, started: done => { const mine = ++turn; clearTimeout(resuming); looking = true; void done.then(() => { if (mine === turn && !lookupHost.isOpen()) goOn(); }); }, letters: () => LETTER, blockOf: node => (node.nodeType === 1 ? node : node.parentElement)?.closest('li > p') || null, sentenceOf: text => ({ text, start: 0, end: [...text].length }),
    /* 查词卡只能放在右边这一栏：左边被网页的窗口盖着 */
    area: () => { const box = $('.vw-side').getBoundingClientRect(); return { left: box.left, top: $('header').getBoundingClientRect().bottom, right: box.right, bottom: box.bottom }; },
    contextOf: block => ({ source: { kind: 'other', title: state?.title || '' }, ...(block.lang === 'ja' ? {} : { studyLanguage: block.lang, assistLanguage: locale }) }) });
  const timers = [setInterval(read, POLL), setInterval(follow, 120)];
  function close() {
    if (closed) return; closed = true;
    for (const timer of timers) clearInterval(timer);
    clearTimeout(resuming); stopClosed(); life.abort(); lookupHost.close(); root.remove(); current = null;
    void invoke('video_web', { operation: 'close' }).catch(() => {}); onClose();
  }
  current = { close };
  const box = page.getBoundingClientRect();
  try { await invoke('video_web', { operation: 'open', url, rect: [box.x, box.y, box.width, box.height] }); void lookupHost.warm().catch(() => {}); }
  catch (error) { close(); toast?.(videoError(error, locale)); return null; }
  return current;
}
