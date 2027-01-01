// SPDX-License-Identifier: GPL-3.0-or-later
/* 播放页：画面铺满整个窗口，没动鼠标时只有画面和字幕；窗口按钮跟着操作条一起出来，空着的地方照样能拖动窗口。
   字幕、点词、查词卡、Alt+T 面板和热键都是阅读层那一套（web/lookup-host.js 起的 reader/library.html?video），这里告诉它现在是哪一句、放在哪里。
   认轨道、转手画面、存进度都在服务那侧（services/video/），这里管放、操作条、字幕列表和选集。 */
import { lookupHost } from './lookup-host.js';
import { attach, abilities } from './video-source.js';
import { sentences, step, formatOffset } from './video-cues.js';
import { lines as align } from './video-lines.js';
import { capture, frame } from './video-capture.js';
import { videoWords, videoError, clock, trackName, languageName, episodeName } from './video-i18n.js';

const STORE = 'megulit-video', SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PREFS = { volume: 1, muted: false, rate: 1, goOn: true, eachLine: false, phonetics: false };
/* 字幕怎么显示，按作品记着；没记过的跟着上一部 */
const LAYOUT = { mode: 'dual', place: 'bottom', back: 'none', assist: '', third: '', lift: 0, assistSize: 64, thirdSize: 64, assistFade: 100, thirdFade: 87, swapped: false };
const MODES = ['main', 'dual', 'triple', 'peek', 'none'], ROLES = ['study', 'assist', 'third'];
const SUBTITLE = /\.(srt|vtt|ass|ssa)$/i, INTRO = /^(op|opening|intro|片头|片頭|オープニング|主題歌)\b|^(片头|片頭|オープニング)/i;
const ICONS = {
  back: '<path d="m14 6-6 6 6 6"/>', play: '<path d="M7.500 5v14l11.500-7z" fill="currentColor"/>', pause: '<path d="M8 5.500v13M16 5.500v13" stroke-width="3.200"/>',
  previous: '<path d="M18 6v12l-9-6zM6 6v12"/>', next: '<path d="M6 6v12l9-6zM18 6v12"/>', again: '<path d="M5 12a7 7 0 1 0 2.200-5.100M5 4v4h4"/>',
  volume: '<path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>', muted: '<path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500zM17 9.500l5 5M22 9.500l-5 5"/>',
  subtitles: '<rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><path d="M7 14.500h6M15.500 14.500h1.500M7 11h2M11.500 11h5.500"/>', lines: '<path d="M4 6.500h11M4 12h11M4 17.500h7M19 5v14M16.500 16.500 19 19l2.500-2.500"/>',
  episodes: '<rect x="3.500" y="9" width="13" height="10" rx="2"/><path d="M7 5.500h11.500a2 2 0 0 1 2 2V15"/>', speed: '<path d="M4.600 17a8.500 8.500 0 1 1 14.800 0M12 13l3.500-4.500"/>', following: '<path d="M6 5.500v13l9-6.500zM18 5.500v13"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', window: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>', close: '<path d="m7 7 10 10M17 7 7 17"/>', minimize: '<path d="M6 12h12"/>', maximize: '<path d="M6.500 6.500h11v11h-11z"/>'
};
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const escape = text => String(text ?? '').replace(/[&<>"']/g, one => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[one]);
const toData = blob => blob && new Promise((done, failed) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.onerror = failed; reader.readAsDataURL(blob); });
function readPrefs() { try { return { ...PREFS, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { return { ...PREFS }; } }

/* 一句是哪种语言：HLS 清单里没写语言时看文字 */
const scriptOf = text => /[\u3041-\u30fa]/.test(text) ? 'ja' : /\p{Script=Hangul}/u.test(text) ? 'ko' : /\p{Script=Han}/u.test(text) ? 'zh' : 'en';
/* 广播字幕把说话人写在句首的括号里：（男）、(ハル) */
const speakerOf = text => /^[（(]([^（）()\n]{1,12})[）)]/.exec(text)?.[1] || '';

export function openPlayer({ api, invoke, locale, toast, id, episode = '', fromStart = false, onClose = () => {} }) {
  const w = videoWords(locale), prefs = readPrefs(), life = new AbortController(), { signal } = life;
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch { /* 存不进就只在这次有效 */ } };
  const button = (name, label, icon, key = '') => `<button type="button" class="vp-btn" data-vp="${name}" aria-label="${escape(label)}" title="${escape(label + (key ? `（${key}）` : ''))}">${svg(icon)}</button>`;
  const root = document.createElement('section');
  root.className = 'vp is-awake';
  root.innerHTML = `<div class="vp-stage"><video class="vp-video" playsinline></video><canvas class="vp-freeze" hidden></canvas><div class="vp-signs" aria-hidden="true"></div><div class="vp-shade" aria-hidden="true"></div><div class="vp-plates" aria-hidden="true"></div>
    <header class="vp-top">${button('close', w.back, 'back', 'Esc')}</header>
    <button type="button" class="vp-skip" data-vp="skip" hidden>${escape(w.skipIntro)}</button>
    <footer class="vp-bar" data-tip-over><div class="vp-line"><input type="range" class="vp-seek" min="0" max="1000" step="1" value="0" aria-label="${escape(w.progress)}"><output class="vp-at" hidden></output><span class="vp-time"></span></div>
      <div class="vp-row"><span class="vp-side"><button type="button" class="vp-btn vp-play" data-vp="play"></button>${button('previous', w.previous, 'previous', 'A')}${button('again', w.again, 'again', 'S')}${button('next', w.next, 'next', 'D')}<span class="vp-sound">${button('mute', w.mute, 'volume', 'M')}<input type="range" class="vp-volume" min="0" max="100" aria-label="${escape(w.volume)}"></span></span>
        <span class="vp-name"><b></b><span></span></span>
        <span class="vp-side vp-end">${button('nextEpisode', w.nextEpisode, 'following')}${button('episodes', w.episodes, 'episodes')}${button('lines', w.lines, 'lines', 'L')}${button('subtitles', w.tracks, 'subtitles', 'C')}${button('speed', w.speed, 'speed')}${button('full', w.fullscreen, 'full', 'F')}</span></div></footer>
    <div class="vp-menu" role="menu" hidden></div><div class="vp-note" role="status" hidden></div><div class="vp-toast" role="status" hidden></div>
    <div class="vp-offer" role="status" hidden><span>${escape(w.noTranslator)}</span><button type="button" class="mg-btn-primary" data-vp="useGoogle">${escape(w.useGoogle)}</button><button type="button" class="mg-btn" data-vp="otherTranslator">${escape(w.otherTranslator)}</button>${button('noOffer', w.close, 'close')}</div></div>
    <aside class="vp-panel" aria-hidden="true"><header><h2></h2><button type="button" class="vp-btn" data-vp="panel" aria-label="${escape(w.close)}" title="${escape(w.close)}">${svg('close')}</button></header><ol></ol></aside><span class="vp-window">${['minimize', 'maximize', 'close'].map(one => `<button type="button" class="vp-btn" data-frame="${one}" aria-label="${escape(w.frame[one])}">${svg(one)}</button>`).join('')}</span>`;
  const $ = selector => root.querySelector(selector);
  const video = $('.vp-video'), stage = $('.vp-stage'), seek = $('.vp-seek'), menu = $('.vp-menu'), note = $('.vp-note'), panel = $('.vp-panel'), rows = panel.querySelector('ol'), freeze = $('.vp-freeze');

  let detail = null, play = null, media = null, tracks = { study: null, assist: null, third: null }, look = { ...LAYOUT }, study = 'ja', native = 'zh', speaks = true, filling = false, version = 0, offset = 0, chapters = [];
  let aligned = align([null]), spoken = [], shown = null, said = null, seconds = 0, host = null;
  let retried = 0, stillAt = 0, held = false, looking = false, closedAt = 0, menuName = '', panelName = '', full = false, closed = false, waking = 0, resuming = 0, saving = 0, loading = 0, dragging = false, streamIndex = 0, passed = null;
  const translations = new Map();

  /* ── 字幕那一层 ── */
  const ready = lookupHost.video().then(async one => {
    if (closed || !one) return;
    host = one;
    host.on('press', press); host.on('release', release); host.on('open', () => { looking = true; });
    host.on('move', wake); host.on('boxes', plates); host.on('moved', up => remember({ lift: Math.round(up * 10) / 10 }));
    host.panel(settings); host.phonetics(prefs.phonetics);
    place(); if (detail) await style(); await Promise.race([host.faces, new Promise(done => setTimeout(done, 1500))]); settled = true; reveal();
  }).catch(error => console.error('video subtitles', error));
  /* 样式和字体都到了才画第一句，只画一次：先画再重画，译文会闪一下、挪一点。在那之前算过的这一句没有画出去，这时补上 */
  let styled = false, settled = false, revealed = false;
  const reveal = () => { if (revealed || !host || !styled || !settled) return; revealed = true; shown = null; paint(); };
  const style = () => api('reader_message', { scope: 'library', message: { type: 'videoStyle', title: detail.work.title }, context: { videoId: id } }).then(result => { for (const reply of result?.replies || []) if (reply.method === 'gameStyleStatus') host?.style(reply.args[0]); host?.title(headline()); }).catch(() => {}).finally(() => { styled = true; });
  /* 正在看的是哪一集：作品名 · 第 N 集 */
  const part = (one = detail?.episodes.find(row => row.id === episode)) => !one ? '' : Number.isFinite(one.number) ? w.episodeNumber(one.number) : detail.episodes.length > 1 ? episodeName(one, detail.work, locale) : '';
  const headline = () => [detail.work.title, part()].filter(Boolean).join(' · ');
  function nameIt() { root.setAttribute('aria-label', headline()); $('.vp-name b').textContent = detail.work.title; $('.vp-name span').textContent = part() ? '· ' + part() : ''; host?.title(headline()); }
  /* 画面占哪一块、操作条占多高，字幕按它排：停在操作条上面，操作条出没都不挪 */
  function place() {
    if (!host) return;
    const box = root.getBoundingClientRect(), width = box.width - (panelName ? panel.offsetWidth : 0);
    host.layout({ stage: { left: box.left, top: box.top, width, height: box.height }, floor: $('.vp-bar').offsetHeight + 8, under: wants('third') ? 2 : 1, up: look.lift, mode: look.mode, place: look.place, back: look.back, assistSize: look.assistSize, thirdSize: look.thirdSize, assistFade: look.assistFade, thirdFade: look.thirdFade, swapped: look.swapped, reveal: video.paused });
  }
  new ResizeObserver(place).observe(root);
  /* 毛玻璃底：字幕那一层模糊不到画面，由这里垫在它下面 */
  function plates(boxes) {
    const home = $('.vp-plates'), list = look.back === 'glass' ? boxes : [], edge = root.getBoundingClientRect();
    while (home.children.length > list.length) home.lastChild.remove();
    while (home.children.length < list.length) home.append(document.createElement('i'));
    list.forEach((box, at) => { Object.assign(home.children[at].style, { left: box.left - edge.left + 'px', top: box.top - edge.top + 'px', width: box.width + 'px', height: box.height + 'px' }); });
  }
  let remembering = 0;
  function remember(change) {
    look = { ...look, ...change }; place(); paintSigns();
    clearTimeout(remembering); remembering = setTimeout(() => void api('video_layout', { id, layout: look }).catch(() => {}), 400);
  }
  function mode(next) { remember({ mode: next }); if (next === 'none') lookupHost.close(); flash(w.modes[next]); host?.repaint(); repaintMenu(); shown = null; paint(); }

  /* ── 开一集 ── */
  /* 换集、换音轨时留着上一帧，新画面出来再淡掉，不闪黑 */
  function hold() {
    if (!video.videoWidth || !freeze.hidden) return;
    freeze.width = video.videoWidth; freeze.height = video.videoHeight;
    try { freeze.getContext('2d').drawImage(video, 0, 0); freeze.hidden = false; freeze.classList.remove('is-leaving'); } catch { /* 画不下来就算了 */ }
  }
  function unfreeze() { if (freeze.hidden || freeze.classList.contains('is-leaving')) return; freeze.classList.add('is-leaving'); setTimeout(() => { if (freeze.classList.contains('is-leaving')) freeze.hidden = true; }, 200); }
  async function load(which, { from = null, again = false, paused = false } = {}) {
    const turn = ++loading;
    parked = null; opening = { which, from, paused };
    hold(); leave();
    root.classList.add('is-loading'); note.hidden = true; paint(null); paintSigns();
    try {
      detail = await api('video_detail', { id });
      if (host) void style().then(reveal);
      episode = which || detail.resume.episode;
      const opened = await api('video_play', { id, episode, can: abilities(), ...(again ? { again } : {}) });
      if (turn !== loading || closed) { void api('video_stop', { session: opened.session }).catch(() => {}); return; }
      play = opened; streamIndex = 0; offset = play.offsetMs / 1000; look = { ...LAYOUT, ...play.layout }; passed = null;
      nameIt();
      $('[data-vp=nextEpisode]').hidden = !following(); $('[data-vp=episodes]').hidden = detail.episodes.length < 2;
      setTracks(play); ahead(from ?? (fromStart ? 0 : play.position)); place(); if (panelName) paintPanel();
      await start(play.source, from ?? (fromStart ? 0 : play.position), paused);
      if (turn === loading) opening = null;
      fromStart = false;
      if (play.source.silent) say(w.silent, '');
      else if (!play.source.seekable) toast?.(w.noSeek);
      else if (!tracks.study && !tracks.assist && play.source.kind !== 'hls') toast?.(play.subtitles.length && play.subtitles.every(one => one.graphic) ? w.graphic : w.noSubtitles);
      else if (tracks.study && !speaks) toast?.(w.noLookup(languageName(study, locale)));
    } catch (error) { if (turn === loading && !closed) { opening = null; root.classList.remove('is-loading'); fail(error); } }
  }
  const following = () => { const at = detail.episodes.findIndex(one => one.id === episode); return at >= 0 ? detail.episodes[at + 1] || null : null; };
  async function start(source, from, paused = false) {
    hold(); media?.detach(); seconds = from;
    retried = retried && Date.now() - retried < 60000 ? retried : 0;
    media = await attach(video, source, { start: from, language: study, onError: () => void broken(), onText: hlsText, onAudio: list => { hlsAudio = list; } });
    if (closed) { media.detach(); return; }
    video.volume = prefs.volume; video.muted = prefs.muted; video.playbackRate = prefs.rate;
    if (!paused) await video.play().catch(() => {});
  }
  /* 窗口直接关掉（收进托盘，或者整页走了）：服务里那一份马上收走，不在后台出声、占着连接。记住停在哪，回到这页再打开，停着等用户按播放 */
  let parked = null, opening = null;
  function park() {
    if (closed || parked || !play && !opening) return;
    const at = opening ? { ...opening, paused: true } : { which: episode, from: seconds || null, paused: true };
    loading++; hold(); video.pause(); leave(); opening = null; held = false; lookupHost.close(); root.classList.remove('is-loading');
    parked = at;
  }
  function unpark(now = false) { if (!parked || closed) return false; const at = parked; void load(at.which, { from: at.from, paused: !now }); return true; }
  let hlsAudio = null, hlsCues = [];
  function hlsText(cues, language) {
    if (!play || play.subtitles.length) return;
    hlsCues = [...hlsCues, ...cues].sort((a, b) => a.start - b.start).filter((one, at, all) => !at || one.start !== all[at - 1].start || one.text !== all[at - 1].text);
    const tag = language || scriptOf(hlsCues.map(one => one.text).join('')), track = { name: '', language: tag, cues: hlsCues };
    if (tag === native) tracks = { ...tracks, assist: track }; else { study = tag; speaks = ['ja', 'en', 'ko', 'zh'].includes(tag); tracks = { ...tracks, study: track }; }
    arrange();
  }
  function leave() {
    if (!play) return;
    save(true); still();
    void api('video_stop', { session: play.session, seconds }).catch(() => {});
    media?.detach(); media = null; play = null; said = null; hlsCues = []; hlsAudio = null; tracks = { study: null, assist: null, third: null }; chapters = []; arrange();
  }
  function save(force = false) {
    if (!play || !(seconds > 0) || (!force && Date.now() - saving < 5000)) return;
    saving = Date.now();
    const duration = media?.duration() || play.source.duration || 0;
    void api('video_progress', { session: play.session, id, episode, seconds, duration, paused: video.paused }).catch(() => {});
  }
  /* 停下的那一帧留给「接着看」，当时屏幕上（或者刚说完）的那句原文和译文一起记在本机 */
  function still() {
    if (!play || !(seconds > 0) || !video.videoWidth || Date.now() - stillAt < 3000) return;
    stillAt = Date.now(); const which = episode, now = said && Math.abs(seconds - said.at) < 12 ? { line: said.text, meaning: said.row || translations.get(said.text) || '' } : {};
    void frame(video, 640, 0.76).then(toData).then(data => data && data.length < 200000 && api('video_still', { id, episode: which, data, ...now })).catch(() => {});
  }
  async function broken() {
    if (!play || closed) return;
    const broke = play, { problem } = await api('video_problem', { ticket: play.source.ticket }).catch(() => ({}));
    if (closed || play !== broke) return;
    /* 网页里认出来的地址过一阵就作废：自己重新认一次，还不行再说 */
    if (broke.renewable && !retried && problem !== 'VIDEO_FORMAT_UNSUPPORTED') { retried = Date.now(); void load(episode, { from: seconds || null, again: true }); return; }
    fail(problem || 'VIDEO_FORMAT_UNSUPPORTED');
  }
  function fail(error) {
    const code = typeof error === 'string' ? error : error?.message;
    if (code === 'VIDEO_CANCELLED') return;
    save(true); video.pause();
    const link = detail?.episodes.find(one => one.id === episode)?.link;
    if (link && code === 'VIDEO_LINK_EXPIRED') { relink(); return; }
    const mend = code === 'VIDEO_FILE_MISSING' && !link ? w.relocate : code === 'VIDEO_SERVER_AUTH' ? w.reconnect : '';
    say(videoError(code, locale), `<div class="vp-tools">${mend ? `<button type="button" class="mg-btn-primary" data-vp="mend">${escape(mend)}</button>` : ''}<button type="button" class="mg-btn" data-vp="retry">${escape(w.retry)}</button></div>`);
  }
  /* 文件挪了地方就重新选，登录过期就重新登录；弄好接着放 */
  async function mend() {
    const at = seconds, page = await import('./video-page.js'), goOnFrom = () => void load(episode, { from: at || null });
    if (['server', 'dav'].includes(detail.work.source)) { page.connectServer({ api, invoke, locale, esc: escape }, { replace: detail.work.origin, protocol: detail.work.source === 'dav' ? 'video-dav' : '', onDone: goOnFrom }); return; }
    if (await page.relocate({ api, invoke, locale, toast }, id)) goOnFrom();
  }
  function relink() {
    say(w.expired, `<form class="vp-link"><input type="url" autocomplete="off" spellcheck="false" placeholder="${escape(w.newLink)}" aria-label="${escape(w.newLink)}" required><button class="mg-btn-primary">${escape(w.goOnWith)}</button></form>`);
    const form = $('.vp-link'), input = form.querySelector('input'), at = seconds;
    input.focus();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      form.querySelector('button').disabled = true;
      try { await (await import('./video-page.js')).openLink({ api, locale, esc: escape }, { id, episode, url: input.value }); await load(episode, { from: at || null }); }
      catch (failure) { note.querySelector('p').textContent = videoError(failure, locale); form.querySelector('button').disabled = false; input.select(); }
    });
  }
  let over = false;
  function say(text, html) { over = false; note.innerHTML = `<p>${escape(text)}</p>${html}`; note.hidden = false; note.classList.toggle('is-small', !html); if (!html) setTimeout(() => { if (note.classList.contains('is-small')) note.hidden = true; }, 6000); }

  function flash(text) { const box = $('.vp-toast'); box.textContent = text; box.hidden = false; box.classList.remove('is-shown'); void box.offsetWidth; box.classList.add('is-shown'); clearTimeout(flash.timer); flash.timer = setTimeout(() => { box.hidden = true; }, 1600); }

  /* ── 字幕 ── */
  function setTracks(data) {
    version = data.version; if ('filling' in data) filling = data.filling;
    if (!data.tracks) return;
    if (!hlsCues.length || data.tracks.study || data.tracks.assist) { tracks = data.tracks; native = data.native; if (data.study) { study = data.study; speaks = data.speaks; } }
    chapters = data.chapters || []; arrange();
  }
  /* 只有母语字幕时它就是主字幕：照样能看，只是没有要学的那一行 */
  function arrange() {
    const main = tracks.study?.cues.length ? tracks.study : null;
    aligned = align([main?.cues, ...['assist', 'third'].map(role => look[role] ? null : tracks[role]?.cues)]);
    starts = aligned.list().map(one => one.start); place();
    spoken = sentences((main || tracks.assist || tracks.third || { cues: [] }).cues);
    shown = null; readied = -2; refused = false; paint(); if (panelName === 'lines') paintPanel();
  }
  /* 边放边取的字幕要来问。平常一秒半问一次；刚打开、刚跳过去、卡住以后刚接上的几秒里，眼前这一句可能才取到，
     隔一秒半再问，短的句子已经过去了，所以问得勤，问到后面还有句子就恢复平常 */
  let poll = 0, asking = false, eager = 0;
  const behind = () => performance.now() < eager && !(tracks.study || tracks.assist || tracks.third)?.cues?.some(one => one.start + offset > video.currentTime + 1);
  async function ask() {
    clearTimeout(poll);
    if (closed || asking) return;
    asking = true;
    if (play && !document.hidden && (play.subtitles.length || version)) {
      const current = play, data = await api('video_cues', { session: current.session, version }).catch(() => null);
      if (data && play === current && !closed) setTracks(data);
    }
    asking = false;
    if (!closed) poll = setTimeout(ask, behind() ? 150 : 1500);
  }
  const hurry = () => { eager = performance.now() + 5000; void ask(); };
  for (const name of ['seeking', 'seeked', 'playing']) video.addEventListener(name, hurry, { signal });
  poll = setTimeout(ask, 1500);
  const automatic = role => !!tracks.study && (role === 'assist' ? look.assist === 'auto' || !look.assist && !tracks.assist : look.third === 'auto');
  const wants = role => look.mode !== 'main' && look.mode !== 'none' && (role === 'assist' || look.mode === 'triple' || look.mode === 'peek' && !!(tracks.third || look.third === 'auto') && !look.third.startsWith('off'));
  function paint(force) {
    if (force !== null) ahead();
    const next = force === null ? null : aligned.at(seconds, offset), key = next && next.text + '\0' + next.rows.join('\0') + '\0' + next.start;
    if (shown && shown.key === key || !shown && !next && force !== null) { if (next) shown.next = next; return; }
    shown = next && { key, next, text: next.text };
    if (next?.text) said = { text: next.text, row: next.rows[0] || '', at: seconds };
    if (panelName === 'lines') follow();
    /* 这部的字号、注音、字体还没到：等它，不先用别的大小画一下 */
    if (!revealed) return;
    if (!next) { host.show(null); return; }
    const rowsNow = [...next.rows], sources = ['subtitle', 'subtitle'];
    ['assist', 'third'].forEach((role, at) => { if (next.text && automatic(role)) { rowsNow[at] = translations.get(next.text) || ''; sources[at] = 'machine'; } });
    host.show({ text: next.text, rows: rowsNow, sources, language: study, native, thirdLanguage: look.third === 'auto' ? native : tracks.third?.language || '', speaker: speakerOf(next.text) });
    if (next.text && ['assist', 'third'].some(role => automatic(role) && wants(role))) translate();
  }
  /* 整条字幕早就在手里：眼下这一句和后面三句的注音、译文先做好，到点一次显示齐 */
  const AHEAD = 3;
  let starts = [], readied = -2, refused = false, translating = 0;
  /* 到时候显示成什么样就按什么样准备（换行、两个人同时说的） */
  const coming = (at = seconds) => { const from = Math.max(0, aligned.index(at, offset)); return [...new Set(starts.slice(from, from + 1 + AHEAD).map(start => aligned.at(start + 0.01 + offset, offset)?.text).filter(Boolean))]; };
  function ahead(at = seconds) {
    const now = aligned.index(at, offset);
    if (now === readied || !host || !styled) return;
    readied = now; refused = false; host.prepare(coming(at), study, native); translate(at);
  }
  /* 没有母语字幕就用机器翻译，离得最近的先翻，同时最多两句。没选过翻译服务的（MODEL_PROVIDER），一句都没发出去，到下一句再问 */
  function translate(at = seconds) {
    if (refused || !['assist', 'third'].some(role => automatic(role) && wants(role))) return;
    for (const one of coming(at)) { if (translating >= 2) return; if (translations.get(one) === undefined) void fetchOne(one, study); }
  }
  async function fetchOne(one, from) {
    translations.set(one, ''); translating += 1;
    try { translations.set(one, (await api('translate_preview', { text: one, ...(from === 'ja' ? {} : { sourceLanguage: from, targetLanguage: native }) })).text || ''); offer(false); }
    catch (error) { if (error?.message === 'MODEL_PROVIDER') { translations.delete(one); refused = true; offer(true); } else setTimeout(() => translations.get(one) || translations.delete(one), 15000); }
    translating -= 1;
    if (closed) return;
    if (shown?.text === one && translations.get(one)) ['assist', 'third'].forEach((role, at) => { if (automatic(role)) host?.late(one, at, translations.get(one), 'machine'); });
    translate();
  }
  /* 原文不是日文时，没亲自选过翻译服务就不把字幕发出去（services/runtime.cjs translate_preview）：说一声，点一下就选好 */
  let declined = false;
  function offer(on) { $('.vp-offer').hidden = !on || declined; }
  async function useGoogle() {
    try { await api('settings_save', { scope: 'translation', values: { provider: 'google' } }); } catch (error) { toast?.(videoError(error, locale)); return; }
    offer(false); refused = false; translate();
  }
  /* 招牌、歌词：ASS 自己写了摆在哪里，照放在原处，不进对话那几行 */
  let signKey = '';
  function paintSigns() {
    const home = $('.vp-signs'), at = seconds - offset, list = look.mode === 'none' ? [] : ['study', 'assist', 'third'].filter(role => look.mode !== 'main' || role === 'study').flatMap(role => role !== 'study' && look[role] ? [] : (tracks[role]?.signs || []).filter(one => one.start <= at && one.end > at)).slice(0, 24);
    const box = [stage.clientWidth, stage.clientHeight], ratio = video.videoWidth ? video.videoWidth / video.videoHeight : 16 / 9, width = Math.min(box[0], box[1] * ratio), height = width / ratio, key = list.map(one => one.start + one.text).join('\0') + width;
    if (key === signKey) return; signKey = key;
    home.innerHTML = list.map(({ text, placed: { an, x, y, size, color } }) => {
      const across = (an - 1) % 3, down = 2 - Math.floor((an - 1) / 3), left = x ?? [0.04, 0.5, 0.96][across], top = y ?? [0.05, 0.5, 0.95][down];
      return `<span style="left:${(box[0] - width) / 2 + left * width}px;top:${(box[1] - height) / 2 + top * height}px;translate:${across * -50}% ${down * -50}%;font-size:${Math.min(0.12, Math.max(0.02, size * 0.78)) * height}px;text-align:${['left', 'center', 'right'][across]};${/^#[0-9a-f]{6}$/i.test(color) ? 'color:' + color : ''}">${escape(text)}</span>`;
    }).join('');
  }

  /* ── 点词 ── 按下就停；没点到词松手接着放；关掉查词卡接着放 */
  let clip = null, clipFor = '';
  function press() {
    clearTimeout(resuming);
    held = held && looking || !video.paused || held && Date.now() - closedAt < 400; looking = false;
    if (prefs.goOn) video.pause();
    if (!play || !shown) return { videoId: id };
    const { next } = shown;
    if (clipFor !== shown.key) {
      clipFor = shown.key; clip = crypto.randomUUID();
      const session = play.session, audio = play.source.chosen;
      void capture({ api, id: clip, video, start: next.start + offset, end: next.end + offset, signal, source: () => play.source.kind === 'convert' ? api('video_switch', { session, stream: streamIndex, audio }) : play.source }).catch(() => {});
    }
    const translation = automatic('assist') ? translations.get(next.text) || '' : next.rows[0] || '';
    return { videoId: id, episode, clip, time: seconds, sentence: next.text, translation, title: detail.work.title, name: detail.work.title === w.untitled ? '' : headline(), assistLanguage: native, ...(study === 'ja' ? {} : { studyLanguage: study }) };
  }
  function release() { setTimeout(() => { if (held && !looking && !lookupHost.isOpen() && !getSelection()?.toString()) goOn(); }, 350); }
  function goOn() { held = false; if (!closed && prefs.goOn && video.paused) void video.play().catch(() => {}); }
  const stopClosed = lookupHost.onClosed(() => {
    if (!looking) return;
    looking = false; closedAt = Date.now();
    /* 和网页那边（video-web.js）一样过一小会儿才放，这期间又开了一张卡就不放 */
    if (held) resuming = setTimeout(() => { if (!looking && !lookupHost.isOpen()) goOn(); }, 160);
  });
  lookupHost.capsule(true, { right: 0, bottom: 0, dock: true });

  /* ── 操作 ── */
  const toggle = () => { held = false; if (unpark(true)) return; if (video.paused) void video.play().catch(() => {}); else video.pause(); };
  const jump = time => { if (!media) return; const end = media.duration(); seconds = Math.max(0, end ? Math.min(end - 0.1, time) : time); passed = null; media.seek(seconds); paint(); paintSigns(); paintTime(); };
  const sentence = move => { const target = step(spoken, seconds, offset, move); if (target) { jump(target.start + 0.01); if (!looking) void video.play().catch(() => {}); } };
  async function close() {
    if (closed) return;
    leave(); closed = true; life.abort(); clearTimeout(poll); clearTimeout(waking); clearTimeout(resuming); stopClosed(); dropListener();
    lookupHost.hole(null); lookupHost.close(); lookupHost.capsule(false); lookupHost.videoOff();
    if (full) await fullscreen(false);
    root.remove(); onClose();
  }
  async function fullscreen(next) {
    full = next; root.classList.toggle('is-full', next);
    const label = next ? w.exitFullscreen : w.fullscreen, control = $('[data-vp=full]');
    control.innerHTML = svg(next ? 'window' : 'full'); control.setAttribute('aria-label', label);
    try { await invoke('window_action', { action: next ? 'fullscreen_on' : 'fullscreen_off' }); } catch { /* 没有原生窗口（测试）时只铺满页面 */ }
  }
  const intro = () => chapters.find(one => INTRO.test(one.title) && seconds >= one.start && seconds < one.end - 3);
  const actions = {
    close, mend, play: toggle, previous: () => sentence(-1), again: () => sentence(0), next: () => sentence(1), full: () => fullscreen(!full), retry: () => load(episode, { from: seconds || null }),
    nextEpisode: () => { const one = following(); if (one) void load(one.id); }, replay: () => { note.hidden = true; jump(0); void video.play(); }, skip: () => { const one = intro(); if (one) jump(one.end); },
    mute: () => { prefs.muted = !prefs.muted; video.muted = prefs.muted; keep(); paintVolume(); }, speed: () => openMenu('speed'), subtitles: () => openMenu('subtitles'),
    useGoogle, otherTranslator: () => lookupHost.settings('translate'), noOffer: () => { declined = true; offer(false); },
    lines: () => openPanel('lines'), episodes: () => openPanel('episodes'), panel: () => openPanel('')
  };
  root.addEventListener('click', event => {
    const name = event.target.closest('[data-vp]')?.dataset.vp;
    if (name) { actions[name]?.(); return; }
    /* 点一项以后菜单重画过，点到的那个按钮已经不在页面上了：不当成点了外面 */
    if (!event.target.isConnected) return;
    if (!event.target.closest('.vp-menu') && !menu.hidden) { shut(); return; }
    if (event.target === video || event.target === freeze || event.target.matches('.vp-shade')) { if (Date.now() - closedAt > 350) toggle(); }
  }, { signal });
  $('.vp-top').addEventListener('mousedown', event => { if (event.button || full || event.detail > 1 || event.target.closest('button')) return; event.preventDefault(); void invoke('plugin:window|start_dragging', { label: 'main' }).catch(() => {}); }, { signal });
  $('.vp-top').addEventListener('dblclick', event => { if (!full && !event.target.closest('button')) void invoke('window_action', { action: 'maximize' }).catch(() => {}); }, { signal });
  $('.vp-window').addEventListener('click', event => { const action = event.target.closest('[data-frame]')?.dataset.frame; if (action === 'close') document.querySelector('[data-window=close]')?.click(); else if (action) void invoke('window_action', { action }).catch(() => {}); }, { signal });
  stage.addEventListener('dblclick', event => { if (event.target === video || event.target.matches('.vp-shade')) fullscreen(!full); }, { signal });

  /* ── 右侧：字幕列表、选集。画面跟着缩窄，不盖住 ── */
  function openPanel(name) {
    panelName = name === panelName ? '' : name;
    root.classList.toggle('has-panel', !!panelName); panel.setAttribute('aria-hidden', String(!panelName));
    for (const one of ['lines', 'episodes']) $(`[data-vp=${one}]`).setAttribute('aria-pressed', String(panelName === one));
    if (panelName) paintPanel();
    place(); setTimeout(() => { signKey = ''; paintSigns(); }, 280);
  }
  function paintPanel() {
    panel.querySelector('h2').textContent = panelName === 'episodes' ? w.episodes : w.lines;
    if (panelName === 'episodes') {
      rows.innerHTML = detail.episodes.map((one, at) => { const share = one.progress?.duration ? Math.min(100, one.progress.seconds / one.progress.duration * 100) : 0; return `<li><button type="button" data-episode="${escape(one.id)}"${one.id === episode ? ' aria-current="true"' : ''}><time>${one.number ?? at + 1}</time><span><b>${escape(episodeName(one, detail.work, locale))}</b>${share ? `<i class="vp-part" style="--part:${one.progress.finished ? 100 : share}%"></i>` : ''}</span></button></li>`; }).join('');
      rows.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
      return;
    }
    const list = tracks.study?.cues.length ? aligned.list() : (tracks.assist || tracks.third)?.cues.map(cue => ({ ...cue, rows: [] })) || [];
    rows.innerHTML = list.map((one, at) => `<li><button type="button" data-line="${at}"><time>${clock(one.start + offset)}</time><span><b lang="${escape(study)}">${escape(one.text)}</b>${one.rows.slice(0, look.mode === 'triple' ? 2 : 1).map((text, row) => text && text !== list[at - 1]?.rows[row] ? `<small>${escape(text)}</small>` : '').join('')}</span></button></li>`).join('') || `<li class="vp-hint">${escape(w.noLines)}</li>`;
    if (list.length && filling) rows.insertAdjacentHTML('beforeend', `<li class="vp-hint">${escape(w.filling)}</li>`);
    at = -1; follow(true);
  }
  /* 当前这句自动居中；用户自己在翻的时候先不拽回来 */
  let at = -1, browsing = 0;
  rows.addEventListener('wheel', () => { browsing = Date.now(); }, { signal, passive: true });
  rows.addEventListener('pointerdown', () => { browsing = Date.now(); }, { signal });
  function follow(now = false) {
    const next = aligned.index(seconds, offset); if (next === at) return;
    rows.querySelector('[aria-current]')?.removeAttribute('aria-current'); at = next;
    const row = rows.querySelector(`[data-line="${next}"]`); row?.setAttribute('aria-current', 'true');
    /* 没露过面的行高度是估的（content-visibility），一下跳过去以后按真的高度再摆一次 */
    const middle = behavior => { const box = rows.getBoundingClientRect(), own = row.getBoundingClientRect(); rows.scrollBy({ top: own.top + own.height / 2 - box.top - box.height / 2, behavior }); };
    if (row && Date.now() - browsing > 4000) { middle(now ? 'instant' : 'smooth'); if (now) requestAnimationFrame(() => { if (row.isConnected && at === next) middle('instant'); }); }
  }
  rows.addEventListener('click', event => {
    const line = event.target.closest('[data-line]'), other = event.target.closest('[data-episode]')?.dataset.episode;
    if (line) { browsing = 0; jump((tracks.study?.cues.length ? tracks.study : tracks.assist || tracks.third).cues[Number(line.dataset.line)].start + offset + 0.01); void video.play().catch(() => {}); }
    if (other && other !== episode) void load(other);
  }, { signal });

  /* ── 弹出的菜单：速度；显示方式、声音和三行字幕 ── */
  const row = (value, label, on) => { const [name, ...rest] = String(label).split(' · '); return `<button type="button" role="menuitemradio" class="vp-item" data-pick="${escape(value)}" aria-checked="${on}">${escape(name)}${rest.length ? `<small>${escape(rest.join(' · '))}</small>` : ''}</button>`; };
  const sounds = () => hlsAudio?.tracks.length ? [hlsAudio.tracks, hlsAudio.chosen] : [play.source.audio, play.source.chosen];
  /* 一行字幕能选什么：文字轨、（副字幕）自动翻译、不显示 */
  function choices(role) {
    const now = tracks[role], text = play.subtitles.filter(one => !one.graphic), forced = role !== 'study' && look[role], auto = role !== 'study' && automatic(role);
    return [...(now?.id === 'file' ? [['file', now.name || w.own, !forced]] : []), ...text.map((one, index) => [one.id, trackName(one, locale, index) + (one.automatic ? ` · ${w.automatic}` : ''), !forced && now?.id === one.id]), ...(role === 'study' ? [] : [['auto', w.auto, auto]]), ['off', w.off, role === 'study' ? !now : forced === 'off' || !now && !auto]];
  }
  async function choose(role, value) {
    if (value === 'file') { remember({ [role]: '' }); arrange(); return; }
    if (role !== 'study') { remember({ [role]: ['auto', 'off'].includes(value) ? value : '' }); if (['auto', 'off'].includes(value)) { arrange(); repaintMenu(); return; } if (role === 'third' && look.mode === 'dual') remember({ mode: 'triple' }); }
    await subtitle({ role, subtitle: value });
  }
  async function hear(value) { if (hlsAudio?.tracks.length) { hlsAudio.chosen = Number(value); hlsAudio.pick(Number(value)); } else await change({ stream: streamIndex, audio: Number(value) }); }
  function menuHTML(name) {
    if (name === 'speed') return `<div class="vp-group" data-group="speed">${SPEEDS.map(one => row(one, one + '×', one === prefs.rate)).join('')}</div>`;
    const [list, chosen] = sounds(), column = (title, group, inner) => `<section><h3>${escape(title)}</h3><div class="vp-group" data-group="${group}">${inner}</div></section>`;
    const graphic = play.subtitles.filter(one => one.graphic);
    return `<div class="vp-modes" role="radiogroup" aria-label="${escape(w.modeLabel)}">${MODES.map(one => `<button type="button" role="radio" data-mode="${one}" aria-checked="${one === look.mode}">${escape(w.modes[one])}</button>`).join('')}</div>
      <div class="vp-columns">${list.length ? column(w.audio, 'audio', list.map((one, index) => row(one.id, trackName(one, locale, index, 'audioTrack') + (one.plays ? '' : ` · ${one.codec}`), one.id === chosen)).join('')) : ''}${ROLES.map(role => column(w.rows[role], role, choices(role).map(one => row(...one)).join(''))).join('')}</div>
      ${tracks.study && !speaks ? `<p class="vp-hint">${escape(w.noLookup(languageName(study, locale)))}</p>` : ''}${graphic.length ? `<p class="vp-hint">${escape(graphic.map((one, index) => trackName(one, locale, index)).join('、'))}：${escape(w.graphic)}</p>` : ''}
      <div class="vp-tools"><button type="button" class="mg-btn" data-tool="file">${escape(w.loadFile)}</button><button type="button" class="mg-btn" data-tool="link">${escape(w.loadLink)}</button><button type="button" class="mg-btn" data-tool="more">${escape(w.settings)}</button></div>
      <form class="vp-link" data-subtitle hidden><input type="url" autocomplete="off" spellcheck="false" placeholder="${escape(w.subtitleLink)}" aria-label="${escape(w.subtitleLink)}" required><button class="mg-btn">${escape(w.loadLink)}</button></form>`;
  }
  function openMenu(name) {
    if (menuName === name && !menu.hidden) { shut(); return; }
    if (!play) return;
    menuName = name; menu.dataset.menu = name; menu.innerHTML = menuHTML(name); menu.hidden = false;
    const anchor = $(`[data-vp=${name}]`).getBoundingClientRect(), edge = stage.getBoundingClientRect();
    menu.style.right = Math.max(24, Math.min(edge.right - anchor.right - 8, edge.width - menu.offsetWidth - 24)) + 'px';
    lookupHost.hole(menu.getBoundingClientRect());
    (menu.querySelector('.vp-item[aria-checked=true]') || menu.querySelector('button'))?.focus({ preventScroll: true });
    wake();
  }
  function shut() { if (menu.hidden) return; menu.hidden = true; lookupHost.hole(null); $(`[data-vp=${menuName}]`)?.focus(); }
  const repaintMenu = () => { if (!menu.hidden) { menu.innerHTML = menuHTML(menuName); lookupHost.hole(menu.getBoundingClientRect()); } };
  async function subtitle(params) {
    try { setTracks(await api('video_subtitle', { session: play.session, ...params })); if (params.path || params.url) toast?.(w.loaded(ROLES.map(role => tracks[role]).find(one => one?.id === 'file')?.name || w.own)); repaintMenu(); host?.repaint(); }
    catch (error) { toast?.(videoError(error, locale)); }
  }
  let offsetTimer = 0;
  function shift(next, quiet = false) {
    offset = next; shown = null; paint(); signKey = ''; paintSigns(); clearTimeout(offsetTimer);
    if (!quiet) { flash(`${w.offset} ${w.seconds(formatOffset(Math.round(offset * 1000)))}`); host?.repaint(); }
    offsetTimer = setTimeout(() => void api('video_offset', { id, offsetMs: Math.round(offset * 1000) }).catch(() => {}), 300);
  }
  const rate = value => { prefs.rate = value; video.playbackRate = value; keep(); };
  async function change(params) { const from = seconds, paused = video.paused; try { play.source = await api('video_switch', { session: play.session, ...params }); await start(play.source, from); if (paused) video.pause(); } catch (error) { toast?.(videoError(error, locale)); } }
  menu.addEventListener('click', async event => {
    const pick = event.target.closest('[data-pick]'), tool = event.target.closest('[data-tool]')?.dataset.tool, next = event.target.closest('[data-mode]')?.dataset.mode;
    if (next) mode(next);
    if (pick) {
      const group = pick.parentElement.dataset.group, value = pick.dataset.pick;
      if (group === 'speed') { rate(Number(value)); shut(); }
      if (group === 'audio') { await hear(value); repaintMenu(); }
      if (ROLES.includes(group)) await choose(group, value);
    }
    if (tool === 'file') { const file = await invoke('pick_patch_file', { title: w.loadFile, directory: '' }).catch(() => null); if (file) await subtitle({ path: file }); }
    if (tool === 'link') { const form = menu.querySelector('[data-subtitle]'); form.hidden = !form.hidden; form.querySelector('input').focus(); }
    if (tool === 'more') { shut(); void lookupHost.settings('video'); }
  }, { signal });
  menu.addEventListener('submit', event => { event.preventDefault(); void subtitle({ url: event.target.querySelector('input').value }); }, { signal });

  /* Alt+T 面板里「影视」那一页有哪些项（reader/video-host.js 用面板自己的控件画） */
  function settings() {
    if (!play) return [];
    const [list, chosen] = sounds(), select = (name, label, options, value, set, again = false) => ({ kind: 'select', name, label, options, value, set, again }), number = (name, label, value, min, max, step, set) => ({ kind: 'number', name, label, value, min, max, step, set, less: w.earlier, more: w.later });
    const track = role => select(role, w.rows[role], choices(role).map(([value, label]) => [value, label]), choices(role).find(one => one[2])?.[0] ?? 'off', value => void choose(role, value));
    const size = (role, name) => ({ kind: 'range', name, label: `${w.rows[role]} · ${name.endsWith('Size') ? w.size : w.opacity}`, value: look[name], min: name.endsWith('Size') ? 30 : 20, max: 100, step: 1, set: value => remember({ [name]: value }) });
    return [
      { title: w.tracks, items: [...(list.length ? [select('audio', w.audio, list.map((one, index) => [one.id, trackName(one, locale, index, 'audioTrack')]), chosen, value => void hear(value))] : []),
        ...(play.qualities.length > 1 ? [select('quality', w.quality, play.qualities.map((one, index) => [index, one || String(index + 1)]), streamIndex, value => { streamIndex = Number(value); hlsAudio = null; void change({ stream: streamIndex, audio: play.source.chosen }); })] : []),
        ...ROLES.map(track), number('offset', w.offsetLabel, offset, -600, 600, 0.1, value => shift(value, true))] },
      { title: w.display, items: [select('mode', w.modeLabel, MODES.map(one => [one, w.modes[one]]), look.mode, mode), select('place', w.placeLabel, Object.entries(w.places), look.place, value => remember({ place: value })), select('back', w.backLabel, Object.entries(w.backs), look.back, value => remember({ back: value })),
        size('assist', 'assistSize'), size('assist', 'assistFade'), size('third', 'thirdSize'), size('third', 'thirdFade'), ...(study === 'en' ? [{ kind: 'check', name: 'phonetics', label: w.phonetics, value: prefs.phonetics, set: value => { prefs.phonetics = value; keep(); host?.phonetics(value); } }] : []), { kind: 'check', name: 'swapped', label: w.swap, value: look.swapped, set: value => remember({ swapped: value }) }, { kind: 'buttons', buttons: [{ label: w.placeReset, run: () => remember({ lift: 0 }) }] }] },
      { title: w.playing, items: [select('rate', w.speed, SPEEDS.map(one => [one, one + '×']), prefs.rate, value => rate(Number(value))), { kind: 'check', name: 'eachLine', label: w.eachLine, value: prefs.eachLine, set: value => { prefs.eachLine = value; keep(); } }, { kind: 'check', name: 'goOn', label: w.pauseOnLookup, value: prefs.goOn, set: value => { prefs.goOn = value; keep(); } }] }
    ];
  }

  /* ── 画面走动 ── */
  const paintTime = () => {
    const all = media?.duration() || 0; $('.vp-time').textContent = all ? '−' + clock(all - seconds) : clock(seconds);
    if (!dragging) { seek.value = all ? seconds / all * 1000 : 0; seek.style.setProperty('--vp-done', (all ? seconds / all * 100 : 0) + '%'); }
    seek.setAttribute('aria-valuetext', clock(seconds)); $('.vp-skip').hidden = !intro();
  };
  const paintVolume = () => { const on = !prefs.muted && prefs.volume > 0, control = $('[data-vp=mute]'); control.innerHTML = svg(on ? 'volume' : 'muted'); control.setAttribute('aria-label', on ? w.mute : w.unmute); const slider = $('.vp-volume'); slider.value = on ? prefs.volume * 100 : 0; slider.style.setProperty('--vp-done', slider.value + '%'); };
  const paintPlay = () => { const control = $('.vp-play'), label = video.paused ? w.play : w.pause; control.innerHTML = svg(video.paused ? 'play' : 'pause'); control.setAttribute('aria-label', label); control.title = label; root.classList.toggle('is-paused', video.paused); host?.layout({ reveal: video.paused }); };
  let frameId = 0;
  const run = () => {
    if (video.paused || closed) return;
    if (!video.seeking && media) {
      seconds = video.currentTime;
      /* 每句停一下：这一句说完、还没换下一句时停 */
      if (prefs.eachLine && shown?.next.end && seconds >= shown.next.end + offset - 0.04 && passed !== shown.key) { passed = shown.key; video.pause(); return; }
      paint(); paintSigns();
    }
    frameId = requestAnimationFrame(run);
  };
  video.addEventListener('timeupdate', () => {
    if (!media || video.seeking) return;
    seconds = video.currentTime; if (!video.paused) paint(); paintTime(); save();
    /* 没有封面的（链接、本地文件）拿放了一会儿的一帧当封面 */
    if (play.needsCover && seconds > 8 && !video.paused) { play.needsCover = false; void frame(video, 640, 0.8).then(toData).then(data => data && api('video_cover', { id, data })).catch(() => {}); }
  }, { signal });
  video.addEventListener('play', () => { paintPlay(); cancelAnimationFrame(frameId); run(); wake(); }, { signal });
  video.addEventListener('pause', () => { paintPlay(); save(true); still(); wake(); }, { signal });
  video.addEventListener('durationchange', paintTime, { signal });
  /* 停着的时候跳到别处，字幕也跟过去 */
  video.addEventListener('seeked', () => { if (!video.paused || !media) return; seconds = video.currentTime; paint(); paintSigns(); paintTime(); }, { signal });
  for (const name of ['waiting', 'seeking']) video.addEventListener(name, () => root.classList.add('is-loading'), { signal });
  for (const name of ['playing', 'seeked', 'canplay']) video.addEventListener(name, () => { root.classList.remove('is-loading'); if (name !== 'canplay') unfreeze(); }, { signal });
  video.addEventListener('ended', () => { save(true); const one = following(); say('', `<div class="vp-tools">${one ? `<button type="button" class="mg-btn-primary" data-vp="nextEpisode">${escape(w.nextEpisode)} · ${escape(part(one) || one.title)}</button>` : ''}<button type="button" class="mg-btn" data-vp="replay">${escape(w.replay)}</button></div>`); over = true; }, { signal });
  /* 放完以后又往回走（拖进度、上一句、按播放），「从头再看」就收起 */
  for (const name of ['seeking', 'play']) video.addEventListener(name, () => { if (over) { over = false; note.hidden = true; } }, { signal });
  seek.addEventListener('input', () => { dragging = true; const all = media?.duration() || 0; seek.style.setProperty('--vp-done', seek.value / 10 + '%'); $('.vp-time').textContent = '−' + clock(all - seek.value / 1000 * all); }, { signal });
  seek.addEventListener('change', () => { dragging = false; jump(seek.value / 1000 * (media?.duration() || 0)); }, { signal });
  seek.addEventListener('pointermove', event => { const box = seek.getBoundingClientRect(), share = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)), tip = $('.vp-at'); tip.hidden = false; tip.textContent = clock(share * (media?.duration() || 0)); tip.style.left = share * box.width + 'px'; }, { signal });
  seek.addEventListener('pointerleave', () => { $('.vp-at').hidden = true; }, { signal });
  $('.vp-volume').addEventListener('input', event => { prefs.volume = event.target.value / 100; prefs.muted = false; video.volume = prefs.volume; video.muted = false; keep(); paintVolume(); }, { signal });
  /* 操作条：动一下鼠标、按一下键就出来，放着不动三秒收起；停着的时候一直在，查词时让开 */
  function awake(on) { root.classList.toggle('is-awake', on); }
  function wake() { awake(true); clearTimeout(waking); waking = setTimeout(() => { if (!video.paused && menu.hidden && !dragging) awake(false); }, 3000); }
  root.addEventListener('pointermove', event => { host?.hover(event.clientX, event.clientY); wake(); }, { signal });
  root.addEventListener('pointerleave', () => { if (!video.paused && menu.hidden && !dragging) { clearTimeout(waking); waking = setTimeout(() => awake(false), 600); } }, { signal });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
    /* 和游戏里同一批热键，用户改过的照用 */
    const hot = { menu: () => lookupHost.settings('video'), cover: () => mode(MODES[(MODES.indexOf(look.mode) + 1) % MODES.length]), log: () => openPanel('lines') }[host?.hotkey(event)];
    if (hot) { event.preventDefault(); void hot(); return; }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target.closest?.('input:not([type=range]):not([type=checkbox]),textarea') && event.key !== 'Escape') return;
    if (event.key === 'Escape') { event.preventDefault(); if (!menu.hidden) shut(); else if (panelName) openPanel(''); else if (full) void fullscreen(false); else void close(); return; }
    const inMenu = !menu.hidden && menu.contains(event.target);
    if (inMenu && ['ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); const all = [...menu.querySelectorAll('button,input')].filter(one => one.offsetParent), index = all.indexOf(event.target); all[(index + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); return; }
    if ((inMenu || panel.contains(event.target)) && [' ', 'Enter'].includes(event.key) || event.target.matches?.('button') && event.key === 'Enter') return;
    const volume = move => { prefs.volume = Math.max(0, Math.min(1, prefs.volume + move)); prefs.muted = false; video.volume = prefs.volume; video.muted = false; keep(); paintVolume(); };
    const keys = { ' ': toggle, k: toggle, a: () => sentence(-1), s: () => sentence(0), d: () => sentence(1), ArrowLeft: () => jump(seconds - 5), ArrowRight: () => jump(seconds + 5), ArrowUp: () => volume(0.05), ArrowDown: () => volume(-0.05), f: () => fullscreen(!full), m: actions.mute, c: actions.subtitles, l: actions.lines, '[': () => shift(Math.round(offset * 10 - 1) / 10), ']': () => shift(Math.round(offset * 10 + 1) / 10) };
    const act = keys[event.key] || keys[event.key.toLowerCase()];
    if (!act) return;
    event.preventDefault(); wake(); act();
  }, { signal });
  /* 顶栏点去了别的页面 */
  addEventListener('megulit-route', () => void close(), { signal });
  for (const name of ['pagehide', 'megulit-home-closed']) addEventListener(name, park, { signal });
  for (const name of ['pageshow', 'focus']) addEventListener(name, () => unpark(), { signal });

  /* 字幕文件拖进来就用 */
  const dropListener = onDrop(invoke, paths => { const file = paths.find(one => SUBTITLE.test(one)); if (file && play) void subtitle({ path: file }); });

  document.body.append(root);
  paintPlay(); paintVolume(); paintTime(); wake();
  void ready; void load(episode);
  /* 放着的时候查到了是哪部作品 */
  const renamed = async () => { const found = await api('video_detail', { id }).catch(() => null); if (found && !closed) { detail = found; nameIt(); } };
  return { close, root, renamed };
}

/* 桌面窗口的拖放给的是真实路径（tauri://drag-drop）；返回取消函数 */
export function onDrop(invoke, take) {
  const internals = window.__TAURI_INTERNALS__;
  let dead = false, stop = () => {};
  if (internals?.transformCallback) {
    const event = 'tauri://drag-drop', handler = internals.transformCallback(message => { if (!dead && message.payload?.paths?.length) take(message.payload.paths); });
    invoke('plugin:event|listen', { event, target: { kind: 'WebviewWindow', label: 'main' }, handler }).then(eventId => {
      stop = () => { window.__TAURI_EVENT_PLUGIN_INTERNALS__?.unregisterListener?.(event, eventId); void invoke('plugin:event|unlisten', { event, eventId }).catch(() => {}); };
      if (dead) stop();
    }).catch(() => {});
  }
  return () => { dead = true; stop(); };
}
