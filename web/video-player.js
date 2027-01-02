// SPDX-License-Identifier: GPL-3.0-or-later
/* 播放页：画面铺满整个窗口，没动鼠标时只有画面和字幕；窗口按钮跟着操作条一起出来，空着的地方照样能拖动窗口。
   字幕、点词、查词卡、Alt+T 面板和热键都是阅读层那一套（web/lookup-host.js 起的 reader/library.html?video），这里告诉它现在是哪一句、放在哪里。
   认轨道、转手画面、存进度都在服务那侧（services/video/），这里管放、操作条、字幕列表和选集。 */
import { lookupHost } from './lookup-host.js';
import { attach, abilities } from './video-source.js';
import { sentences, step, formatOffset, firstAfter, textAt } from './video-cues.js';
import { lines as align } from './video-lines.js';
import { capture, frame } from './video-capture.js';
import { episodeTitle, episodeLine } from './episode-title.js';
import { progress } from './video-progress.js';
import { videoWords, videoError, clock, trackName, languageName, episodeName } from './video-i18n.js';

const STORE = 'megulit-video', SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PREFS = { volume: 1, muted: false, rate: 1, goOn: true, eachLine: false, phonetics: false, gaps: false, slow: false };
/* 没人说话时放多快；前后各留一点，不切到话头话尾；空得太短的不动 */
const FAST = 3, LEAD = 0.6, EMPTY = 2.4, SLOW = 0.75;
/* 字幕怎么显示，按作品记着；没记过的跟着上一部 */
const LAYOUT = { view: 'all', place: 'bottom', back: 'none', lift: 0 }, VIEWS = ['all', 'first', 'none'];
/* 一行没单独调过时多大、多深：第一行大，其余小一号，第三行起再淡一点 */
const sizeAt = at => at ? 64 : 100, fadeAt = at => at > 1 ? 87 : 100;
/* 自动翻译能翻成哪些语言 */
const TARGETS = ['zh', 'zh-Hant', 'en', 'ja', 'ko', 'fr', 'es', 'de', 'it', 'pt', 'ru', 'vi'];
const baseOf = tag => String(tag || '').split('-')[0];
const NONE = [], SUBTITLE = /\.(srt|vtt|ass|ssa)$/i, INTRO = /^(op|opening|intro|片头|片頭|オープニング|主題歌)\b|^(片头|片頭|オープニング)/i, OUTRO = /^(ed|ending|credits|outro|片尾|エンディング)\b|^(片尾|エンディング)/i;
const ICONS = {
  back: '<path d="m14 6-6 6 6 6"/>', play: '<path d="M7.500 5v14l11.500-7z" fill="currentColor"/>', pause: '<path d="M8 5.500v13M16 5.500v13" stroke-width="3.200"/>',
  previous: '<path d="m14.500 5.500-6.500 6.500 6.500 6.500" stroke-width="2"/>', next: '<path d="m9.500 5.500 6.500 6.500-6.500 6.500" stroke-width="2"/>', again: '<path d="M5 12a7 7 0 1 0 2.200-5.100M5 4v4h4"/>',
  volume: '<path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>', muted: '<path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500zM17 9.500l5 5M22 9.500l-5 5"/>',
  subtitles: '<rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><path d="M7 14.500h6M15.500 14.500h1.500M7 11h2M11.500 11h5.500"/>', lines: '<path d="M4 6.500h11M4 12h11M4 17.500h7M19 5v14M16.500 16.500 19 19l2.500-2.500"/>',
  episodes: '<rect x="3.500" y="9" width="13" height="10" rx="2"/><path d="M7 5.500h11.500a2 2 0 0 1 2 2V15"/>', speed: '<path d="M4.600 17a8.500 8.500 0 1 1 14.800 0M12 13l3.500-4.500"/>', following: '<path d="M6 5.500v13l9-6.500z" fill="currentColor"/><path d="M18 5.500v13" stroke-width="2"/>',
  star: '<path d="m12 4.500 2.300 4.900 5.200.7-3.800 3.700.9 5.300L12 16.600l-4.600 2.500.9-5.300-3.800-3.700 5.200-.7z"/>', search: '<circle cx="11" cy="11" r="6"/><path d="m15.500 15.500 4 4"/>', open: '<path d="m10 7 5 5-5 5"/>', grip: '<path d="M6 9h12M6 15h12"/>',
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
  root.innerHTML = `<div class="vp-stage"><video class="vp-video" playsinline></video><canvas class="vp-freeze" hidden></canvas><div class="vp-signs" aria-hidden="true"></div><div class="vp-shade" aria-hidden="true"></div><div class="vp-plates" aria-hidden="true"></div><p class="vp-opening" aria-hidden="true"><b></b><span></span></p>
    <header class="vp-top">${button('close', w.back, 'back', 'Esc')}</header>
    <button type="button" class="vp-skip" data-vp="skip" hidden>${escape(w.skipIntro)}</button><button type="button" class="vp-skip vp-following" data-vp="nextEpisode" hidden></button>
    <footer class="vp-bar" data-tip-over><div class="vp-line"><canvas class="vp-track" aria-hidden="true"></canvas><input type="range" class="vp-seek" min="0" max="1000" step="1" value="0" aria-label="${escape(w.progress)}"><div class="vp-at" aria-hidden="true" hidden><span class="vp-thumb" hidden><canvas></canvas></span><p></p><small><time></time><span></span></small></div><span class="vp-time"></span></div>
      <div class="vp-row"><span class="vp-side"><button type="button" class="vp-btn vp-play" data-vp="play"></button>${button('previous', w.previous, 'previous', 'A')}${button('again', w.again, 'again', 'S')}${button('next', w.next, 'next', 'D')}<span class="vp-sound">${button('mute', w.mute, 'volume', 'M')}<input type="range" class="vp-volume" min="0" max="100" aria-label="${escape(w.volume)}"></span></span>
        <span class="vp-name"><b></b><span></span></span>
        <span class="vp-side vp-end">${button('nextEpisode', w.nextEpisode, 'following')}${button('episodes', w.episodes, 'episodes')}${button('lines', w.lines, 'lines', 'L')}${button('subtitles', w.tracks, 'subtitles', 'C')}${button('speed', w.playing, 'speed')}${button('full', w.fullscreen, 'full', 'F')}</span></div></footer>
    <div class="vp-menu" role="menu" hidden></div><div class="vp-note" role="status" hidden></div><div class="vp-toast" role="status" hidden></div>
    <div class="vp-offer" role="status" hidden><span>${escape(w.noTranslator)}</span><button type="button" class="mg-btn-primary" data-vp="useGoogle">${escape(w.useGoogle)}</button><button type="button" class="mg-btn" data-vp="otherTranslator">${escape(w.otherTranslator)}</button>${button('noOffer', w.close, 'close')}</div></div>
    <aside class="vp-panel" aria-hidden="true"><header><h2></h2><button type="button" class="vp-btn" data-vp="panel" aria-label="${escape(w.close)}" title="${escape(w.close)}">${svg('close')}</button></header><label class="vp-find" hidden>${svg('search')}<input type="search" autocomplete="off" spellcheck="false" placeholder="${escape(w.findLine)}" aria-label="${escape(w.findLine)}"></label><ol></ol></aside><span class="vp-window">${['minimize', 'maximize', 'close'].map(one => `<button type="button" class="vp-btn" data-frame="${one}" aria-label="${escape(w.frame[one])}">${svg(one)}</button>`).join('')}</span>`;
  const $ = selector => root.querySelector(selector);
  /* 大屏幕上控件放大一档（video.css 的 --vp-zoom）：量出来的是屏幕上的大小，写回去要除掉 */
  const zoom = () => parseFloat(getComputedStyle(root).getPropertyValue('--vp-zoom')) || 1, wideOf = node => node.getBoundingClientRect().width;
  const video = $('.vp-video'), stage = $('.vp-stage'), seek = $('.vp-seek'), menu = $('.vp-menu'), note = $('.vp-note'), panel = $('.vp-panel'), rows = panel.querySelector('ol'), find = $('.vp-find input'), freeze = $('.vp-freeze');

  let detail = null, play = null, media = null, lines = [], look = { ...LAYOUT }, study = 'ja', native = 'zh', filling = false, version = 0, offset = 0, chapters = [];
  let aligned = align([null]), axis = null, others = NONE, spoken = [], shown = null, said = null, seconds = 0, host = null;
  let retried = 0, stillAt = 0, held = false, looking = false, closedAt = 0, menuName = '', menuPage = '', loop = null, slowly = null, panelName = '', full = false, closed = false, waking = 0, resuming = 0, saving = 0, loading = 0, dragging = false, streamIndex = 0, passed = null;
  const translations = new Map(), refused = new Set();

  const bar = progress({ seek, track: $('.vp-track'), tip: $('.vp-at'), video, signal,
    /* 小图要往上让多少才不碰字幕；让到顶也放不下是 null */
    clear: rect => {
      let up = 0;
      for (const box of [...(look.view === 'none' ? [] : captions)].sort((a, b) => b.top + b.height - a.top - a.height))
        if (box.left < rect.right + 16 && box.left + box.width > rect.left - 16 && box.top < rect.bottom - up + 12 && box.top + box.height > rect.top - up - 12) up = rect.bottom - box.top + 12;
      return rect.top - up < stage.getBoundingClientRect().top + 8 ? null : up;
    },
    /* 实在没有空地方才盖在字幕上，盖住的那一块字幕让开 */
    over: rect => { if (menu.hidden) lookupHost.hole(rect); },
    read: () => ({ duration: media?.duration() || play?.source.duration || 0, seconds, offset, cues: axis?.cues || NONE, chapters, language: axis?.language || study, source: play?.source, local: detail?.work.source === 'local' }) });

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
  let styled = false, settled = false, revealed = false, captions = [];
  const reveal = () => { if (revealed || !host || !styled || !settled) return; revealed = true; shown = null; paint(); };
  const style = () => api('reader_message', { scope: 'library', message: { type: 'videoStyle', title: detail.work.title }, context: { videoId: id } }).then(result => { for (const reply of result?.replies || []) if (reply.method === 'gameStyleStatus') host?.style(reply.args[0]); host?.title(headline()); }).catch(() => {}).finally(() => { styled = true; });
  /* 正在看的是哪一集：作品名 · 第 N 集 */
  const part = (one = detail?.episodes.find(row => row.id === episode)) => !one ? '' : Number.isFinite(one.number) ? w.episodeNumber(one.number) : detail.episodes.length > 1 ? episodeName(one, detail.work, locale) : '';
  const headline = () => [detail.work.title, part()].filter(Boolean).join(' · ');
  function nameIt() { root.setAttribute('aria-label', headline()); for (const where of ['.vp-name', '.vp-opening']) { const name = $(where + ' b'); name.textContent = detail.work.title; name.lang = /[\u3041-\u30ff]/.test(detail.work.title) ? 'ja' : ''; { const one = detail.episodes.find(row => row.id === episode), line = one && episodeLine(one, detail.work, locale, w.episodeNumber) || part(); $(where + ' span').textContent = line ? ' · ' + line : ''; } } host?.title(headline()); }
  /* 画面占哪一块、操作条占多高，字幕按它排：停在操作条上面，操作条出没都不挪 */
  function place() {
    if (!host) return;
    /* 旁边开着台词列表时画面不缩：字还是那么大，留在画面正中；正中放不下一行话了才挪到空着的那一边 */
    if (!menu.hidden) putMenu();
    const box = root.getBoundingClientRect(), side = panelName ? wideOf(panel) : 0, middle = box.width - 2 * (side + 24), clear = !side ? null : middle >= box.width * 0.5 ? { left: box.left + side + 24, width: middle } : { left: box.left + 24, width: box.width - side - 48 };
    host.layout({ stage: { left: box.left, top: box.top, width: box.width, height: box.height }, clear, floor: $('.vp-bar').getBoundingClientRect().height + 8, up: look.lift, view: look.view, place: look.place, back: look.back, rows: visible().map(one => ({ key: one.key, main: drawn(one), language: one.language, size: one.size, fade: one.fade, peek: one.peek, speaks: one.speaks })), reveal: video.paused || peeked === shown?.key });
  }
  new ResizeObserver(() => place()).observe(root);
  /* 毛玻璃底：字幕那一层模糊不到画面，由这里垫在它下面 */
  function plates(boxes) {
    if (boxes.length) { captions = boxes; bar.avoid(); }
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
  /* 用户勾的都显示、只看第一行、全部隐藏 */
  function view(next) { remember({ view: next }); if (next === 'none') lookupHost.close(); flash(w.views[next]); host?.repaint(); repaintMenu(); shown = null; paint(); }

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
    hold(); leave(); loop = slowly = null; bar.clear();
    root.classList.add('is-loading'); root.classList.toggle('is-opening', freeze.hidden); note.hidden = true; paint(null); paintSigns();
    try {
      /* 等资料时又换了一集：晚到的这一份不算，不然写着旧的那集 */
      const found = await api('video_detail', { id });
      if (turn !== loading || closed) return;
      detail = found; episode = which || detail.resume.episode;
      if (host) void style().then(reveal);
      nameIt();
      const opened = await api('video_play', { id, episode, can: abilities(), ...(again ? { again } : {}) });
      if (turn !== loading || closed) { void api('video_stop', { session: opened.session }).catch(() => {}); return; }
      play = opened; streamIndex = 0; offset = play.offsetMs / 1000; look = { ...LAYOUT, ...play.layout }; passed = null;
      nameIt();
      $('.vp-row [data-vp=nextEpisode]').hidden = !following(); { const one = following(); $('.vp-following').textContent = one ? [w.nextEpisode, part(one)].filter(Boolean).join(' · ') : ''; } $('[data-vp=episodes]').hidden = detail.episodes.length < 2;
      setTracks(play); ahead(from ?? (fromStart ? 0 : play.position)); place(); if (panelName) paintPanel();
      await start(play.source, from ?? (fromStart ? 0 : play.position), paused);
      if (turn === loading) opening = null;
      fromStart = false;
      if (play.source.silent) say(w.silent, '');
      else if (!play.source.seekable) toast?.(w.noSeek);
      else if (!lines.some(one => !one.auto) && play.source.kind !== 'hls') toast?.(play.subtitles.length && play.subtitles.every(one => one.graphic) ? w.graphic : w.noSubtitles);
      else if (silent()) toast?.(w.noLookup(languageName(study, locale)));
    } catch (error) { if (turn === loading && !closed) { opening = null; root.classList.remove('is-loading'); fail(error); } }
  }
  const following = () => { const at = detail.episodes.findIndex(one => one.id === episode); return at >= 0 ? detail.episodes[at + 1] || null : null; };
  async function start(source, from, paused = false) {
    const turn = loading;
    hold(); media?.detach(); seconds = from;
    retried = retried && Date.now() - retried < 60000 ? retried : 0;
    media = await attach(video, source, { start: from, language: study, onError: () => void broken(), onText: hlsText, onAudio: list => { hlsAudio = list; } });
    if (closed) { media.detach(); return; }
    video.volume = prefs.volume; video.muted = prefs.muted; video.playbackRate = prefs.rate;
    /* 字幕那一层还在起来时等它一下：从第一格画面起就有字幕。等的时候用户自己按过播放（或者又按了暂停），就照他的，不再替他放 */
    let touched = false; const touch = () => { touched = true; };
    video.addEventListener('play', touch, { signal });
    if (!host) await Promise.race([ready, new Promise(done => setTimeout(done, 2500))]);
    video.removeEventListener('play', touch);
    if (closed || turn !== loading) return;
    if (!paused && !touched) await video.play().catch(() => {});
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
  let hlsAudio = null, hlsCues = [], hlsTag = '';
  /* m3u8 自己带的字幕由播放器读出来：告诉服务是哪种语言，排在哪一行、要不要翻译照样由用户勾的那几行定 */
  function hlsText(cues, language) {
    if (!play || play.subtitles.some(one => one.id !== 'page')) return;
    hlsCues = [...hlsCues, ...cues].sort((a, b) => a.start - b.start).filter((one, at, all) => !at || one.start !== all[at - 1].start || one.text !== all[at - 1].text);
    const tag = language || scriptOf(hlsCues.map(one => one.text).join('')), { session } = play;
    if (tag !== hlsTag) { hlsTag = tag; void api('video_lines', { session, page: tag }).then(data => { if (play?.session === session) setTracks(data); }).catch(() => {}); return; }
    lines = lines.map(one => one.page ? { ...one, cues: hlsCues } : one); arrange();
  }
  function leave() {
    if (!play) return;
    save(true); still();
    void api('video_stop', { session: play.session, seconds }).catch(() => {});
    media?.detach(); media = null; play = null; said = null; hlsCues = []; hlsTag = ''; hlsAudio = null; lines = []; chapters = []; arrange();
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
    stillAt = Date.now(); const which = episode, now = said && Math.abs(seconds - said.at) < 12 ? { line: said.text, meaning: meaning(said.next) } : {};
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
  function say(text, html) { over = false; note.classList.remove('is-over'); note.innerHTML = `<p>${escape(text)}</p>${html}`; note.hidden = false; note.classList.toggle('is-small', !html); if (!html) setTimeout(() => { if (note.classList.contains('is-small')) note.hidden = true; }, 6000); }

  /* undo：说完以后还能反悔的事，旁边带一个撤销 */
  function flash(text, undo = null) { const box = $('.vp-toast'); box.textContent = text; box.classList.toggle('can-undo', !!undo); if (undo) { const back = document.createElement('button'); back.type = 'button'; back.textContent = w.undo; back.onclick = () => { box.hidden = true; undo(); }; box.append(back); } box.hidden = false; box.classList.remove('is-shown'); void box.offsetWidth; box.classList.add('is-shown'); clearTimeout(flash.timer); flash.timer = setTimeout(() => { box.hidden = true; }, undo ? 5000 : 1600); }

  /* ── 字幕 ── */
  function setTracks(data) {
    version = data.version; if ('filling' in data) filling = data.filling;
    if (!data.lines) return;
    lines = data.lines.map(one => one.page ? { ...one, cues: hlsCues } : one); play.subtitles = data.subtitles; native = data.native; if (data.study) study = data.study;
    chapters = data.chapters || []; arrange();
  }
  /* 勾着的那几行，从上到下；visible 是眼下真的画出来的 */
  const ticked = () => lines.filter(one => !one.hidden).map((one, at) => ({ ...one, size: one.size ?? sizeAt(at), fade: one.fade ?? fadeAt(at) }));
  const visible = () => ticked().slice(0, { all: Infinity, first: 1, none: 0 }[look.view]), mother = one => baseOf(one?.language) === baseOf(native);
  /* 阅读层画哪一行（标注音、标生词）：日文的优先，再是别的要学的语言；只有母语字幕时没有 */
  const drawn = one => one.key === axis?.key && !mother(one), silent = () => !!axis && !mother(axis) && !axis.speaks;
  /* 几条轨按其中一条的时间对齐，一句一句地走：能学的那条领头，没有的话用有的那条 */
  function arrange() {
    const all = lines.filter(one => !one.auto), rank = one => (one.cues.length ? 0 : 8) + (mother(one) ? 4 : 0) + (one.speaks ? 0 : 2) + (baseOf(one.language) === 'ja' ? 0 : 1);
    axis = [...all].sort((a, b) => rank(a) - rank(b))[0] || null; others = all.filter(one => one !== axis);
    aligned = align([axis?.cues, ...others.map(one => one.cues)]);
    starts = aligned.list().map(one => one.start);
    spoken = sentences(axis?.cues || []); bar.draw();
    shown = null; readied = -2; refused.clear(); place(); paint(); if (panelName === 'lines') paintPanel();
  }
  /* 边放边取的字幕要来问。平常一秒半问一次；刚打开、刚跳过去、卡住以后刚接上的几秒里，眼前这一句可能才取到，
     隔一秒半再问，短的句子已经过去了，所以问得勤，问到后面还有句子就恢复平常 */
  let poll = 0, asking = false, eager = 0;
  const behind = () => performance.now() < eager && !axis?.cues.some(one => one.start + offset > video.currentTime + 1);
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
  /* 这一句每一行写什么。自动翻译照着和它不同语言的那条翻 */
  const wordsOf = (next, one) => one.key === axis?.key ? next.text : next.rows[others.findIndex(other => other.key === one.key)] || '';
  const sourceOf = one => [axis, ...others].find(item => item && baseOf(item.language) !== baseOf(one.language)) || null;
  const pairOf = one => { const from = sourceOf(one); return from && { from, tag: baseOf(from.language), to: one.language }; };
  const memo = (pair, text) => `${pair.tag}>${pair.to}\0${text}`;
  const textOf = (next, one) => { if (!one.auto) return wordsOf(next, one); const pair = pairOf(one), text = pair && wordsOf(next, pair.from); return text && translations.get(memo(pair, text)) || ''; };
  const visibleAutos = () => visible().filter(one => one.auto);
  /* 母语怎么说：收藏、做卡用的译文。没勾母语的，就用别的一行 */
  const meaning = (next, but = '') => { const list = ticked().filter(one => one.key !== but && !drawn(one)), one = list.find(item => mother(item) && textOf(next, item)) || list.find(item => textOf(next, item)); return one ? textOf(next, one) : ''; };
  function paint(force) {
    if (force !== null) ahead();
    const next = force === null ? null : aligned.at(seconds, offset), key = next && next.text + '\0' + next.rows.join('\0') + '\0' + next.start;
    if (shown && shown.key === key || !shown && !next && force !== null) { if (next) shown.next = next; return; }
    shown = next && { key, next, text: next.text };
    if (next?.text) said = { text: next.text, next, at: seconds };
    if (panelName === 'lines') follow();
    /* 这部的字号、注音、字体还没到：等它，不先用别的大小画一下 */
    if (!revealed) return;
    if (!next) { host.show(null); return; }
    const list = visible(), own = list.some(drawn), rows = Object.fromEntries(list.filter(one => !drawn(one)).map(one => [one.key, textOf(next, one)]));
    host.show({ text: own ? next.text : '', basis: next.text, rows, language: axis && !mother(axis) ? baseOf(axis.language) : study, native, translation: meaning(next), speaker: speakerOf(next.text) });
    if (peeked && peeked !== key) { peeked = ''; host.layout({ reveal: video.paused }); }
    translate();
  }
  /* 平时藏着的那几行：按一下 V 看这一句的 */
  let peeked = '';
  function peek() { if (!shown || !ticked().some(one => one.peek)) return; peeked = peeked ? '' : shown.key; host?.layout({ reveal: video.paused || !!peeked }); }
  /* 整条字幕早就在手里：眼下这一句和后面三句的注音、译文先做好，到点一次显示齐 */
  const AHEAD = 3;
  let starts = [], readied = -2, translating = 0;
  /* 到时候显示成什么样就按什么样准备（换行、两个人同时说的） */
  const coming = (at = seconds) => { const from = Math.max(0, aligned.index(at, offset)); return [...new Map(starts.slice(from, from + 1 + AHEAD).map(start => aligned.at(start + 0.01 + offset, offset)).filter(Boolean).map(one => [one.text, one])).values()]; };
  function ahead(at = seconds) {
    const now = aligned.index(at, offset);
    if (now === readied || !host || !styled) return;
    readied = now; refused.clear(); if (visible().some(drawn)) host.prepare(coming(at).map(one => one.text), baseOf(axis.language), native); translate(at);
  }
  /* 自动翻译的那几行，离得最近的句子先翻；要翻的语言多，同时翻的也多一点。没选过翻译服务的（MODEL_PROVIDER），一句都没发出去，到下一句再问 */
  function translate(at = seconds) {
    const autos = visibleAutos(); if (!autos.length) return;
    for (const next of coming(at)) for (const one of autos) {
      const pair = pairOf(one), text = pair && wordsOf(next, pair.from); if (!text || refused.has(pair.tag + pair.to)) continue;
      if (translating >= Math.min(4, 1 + autos.length)) return;
      if (translations.get(memo(pair, text)) === undefined) void fetchOne(text, pair);
    }
  }
  async function fetchOne(text, pair) {
    const key = memo(pair, text), home = baseOf(pair.to) === baseOf(native);
    translations.set(key, ''); translating += 1;
    try { translations.set(key, (await api('translate_preview', { text, ...(pair.tag === 'ja' && home ? {} : { sourceLanguage: pair.tag, targetLanguage: pair.to }) })).text || ''); offer(false); }
    catch (error) { if (error?.message === 'MODEL_PROVIDER') { translations.delete(key); refused.add(pair.tag + pair.to); offer(true); } else setTimeout(() => translations.get(key) || translations.delete(key), 15000); }
    translating -= 1;
    if (closed) return;
    const value = translations.get(key);
    if (value && shown && wordsOf(shown.next, pair.from) === text) for (const one of visibleAutos()) if (one.language === pair.to) host?.late(shown.next.text, one.key, value, home);
    translate();
  }
  /* 没亲自选过翻译服务就不把字幕发出去（services/runtime.cjs translate_preview；日文翻成母语用的是游戏里那一份设置，不用再问）：说一声，点一下就选好 */
  let declined = false;
  function offer(on) { $('.vp-offer').hidden = !on || declined; }
  async function useGoogle() {
    try { await api('settings_save', { scope: 'translation', values: { provider: 'google' } }); } catch (error) { toast?.(videoError(error, locale)); return; }
    offer(false); refused.clear(); translate();
  }

  /* ── 收藏一句 ── 和查词卡上的「收藏句子」是同一份（学习 → 句子）；按错了能撤销 */
  const stars = new Map(), tongueOf = one => !one || baseOf(one.language) === 'ja' ? {} : { studyLanguage: baseOf(one.language) };
  const star = (type, text, translation) => api('reader_message', { scope: 'library', message: { type, text, translation }, context: { videoId: id, ...tongueOf(axis) } }).then(result => { const reply = (result?.replies || []).find(one => one.method === 'sentenceState')?.args || []; if (reply[2] || !reply.length) throw Error(reply[2] || 'SENTENCE'); stars.set(text, reply[1]); paintStars(); return reply; });
  const paintStars = () => { for (const one of rows.querySelectorAll('[data-star]')) { const on = stars.get(one.parentElement.querySelector('b').textContent) === true; one.setAttribute('aria-pressed', String(on)); } };
  async function keepLine(text, translation) {
    if (!text) return;
    try {
      if (stars.get(text)) { await star('sentenceDelete', text, ''); flash(w.unsaved, () => void keepLine(text, translation)); return; }
      const [, , , created] = await star('sentenceSave', text, translation);
      flash(created ? w.saved : w.savedBefore, created ? () => void star('sentenceDelete', text, '').then(() => flash(w.unsaved), () => {}) : null);
    } catch { flash(w.notSaved); }
  }
  const saveNow = () => { const line = shown?.next; if (line?.text && !mother(axis)) void keepLine(line.text.replace(/\s*\n\s*/g, ' ').trim(), meaning(line)); };
  /* 招牌、歌词：ASS 自己写了摆在哪里，照放在原处，不进对话那几行 */
  let signKey = '';
  function paintSigns() {
    const home = $('.vp-signs'), at = seconds - offset, list = [...new Map(visible().flatMap(line => line.signs).filter(one => one.start <= at && one.end > at).map(one => [JSON.stringify(one), one])).values()].slice(0, 24);
    const box = [stage.clientWidth, stage.clientHeight], ratio = video.videoWidth ? video.videoWidth / video.videoHeight : 16 / 9, width = Math.min(box[0], box[1] * ratio), height = width / ratio, key = list.map(one => one.start + one.text).join('\0') + width;
    if (key === signKey) return; signKey = key;
    home.innerHTML = list.map(({ text, placed: { an, x, y, size, color } }) => {
      const across = (an - 1) % 3, down = 2 - Math.floor((an - 1) / 3), left = x ?? [0.04, 0.5, 0.96][across], top = y ?? [0.05, 0.5, 0.95][down];
      return `<span style="left:${(box[0] - width) / 2 + left * width}px;top:${(box[1] - height) / 2 + top * height}px;translate:${across * -50}% ${down * -50}%;font-size:${Math.min(0.12, Math.max(0.02, size * 0.78)) * height}px;text-align:${['left', 'center', 'right'][across]};${/^#[0-9a-f]{6}$/i.test(color) ? 'color:' + color : ''}">${escape(text)}</span>`;
    }).join('');
  }

  /* ── 点词 ── 按下就停；没点到词松手接着放；关掉查词卡接着放 */
  let clip = null, clipFor = '';
  function press(row = axis?.key) {
    clearTimeout(resuming);
    held = held && looking || !video.paused || held && Date.now() - closedAt < 400; looking = false;
    if (prefs.goOn) video.pause();
    if (!play || !shown) return { videoId: id };
    const { next } = shown, line = lines.find(one => one.key === row) || axis, own = next.start === null ? textAt(line?.cues || [], seconds, offset)[0] : null, { start, end } = own || next;
    if (clipFor !== shown.key) {
      clipFor = shown.key; clip = crypto.randomUUID();
      const session = play.session, audio = play.source.chosen;
      void capture({ api, id: clip, video, start: (start ?? seconds - offset) + offset, end: (end ?? seconds - offset + 3) + offset, signal, source: () => play.source.kind === 'convert' ? api('video_switch', { session, stream: streamIndex, audio }) : play.source }).catch(() => {});
    }
    return { videoId: id, episode, clip, time: seconds, sentence: textOf(next, line) || next.text, translation: meaning(next, line?.key), title: detail.work.title, name: detail.work.title === w.untitled ? '' : headline(), assistLanguage: native, ...tongueOf(line) };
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
  /* 一句一句地听：循环这一句、重听时放慢、没人说话时快放 */
  const nowLine = () => step(spoken, seconds, offset, 0);
  const wanted = () => {
    if (slowly && seconds >= slowly.start - 0.5 && seconds < slowly.end) return Math.min(SLOW, prefs.rate); slowly = null;
    if (!prefs.gaps || loop || !spoken.length) return prefs.rate;
    const at = seconds - offset, next = firstAfter(spoken, at), from = (spoken[next - 1]?.end ?? -LEAD) + LEAD, until = spoken[next]?.start - LEAD;
    return until - from > EMPTY - LEAD && at >= from && at < until ? Math.max(FAST, prefs.rate) : prefs.rate;
  };
  function pace() {
    const next = wanted(); if (video.playbackRate !== next) video.playbackRate = next;
    const fast = next > prefs.rate; if (root.classList.contains('is-fast') !== fast) root.classList.toggle('is-fast', fast);
  }
  const paintLearn = () => { const on = !!loop || prefs.eachLine || prefs.gaps || prefs.slow || prefs.rate !== 1; $('[data-vp=speed]').setAttribute('aria-pressed', String(on)); if (menuName === 'speed') repaintMenu(); };
  const switches = {
    loop: { on: () => !!loop, set: on => { loop = on ? nowLine() : null; if (on && loop && !(seconds >= loop.start && seconds < loop.end)) jump(loop.start + 0.01); } },
    eachLine: { on: () => prefs.eachLine, set: on => { prefs.eachLine = on; } }, gaps: { on: () => prefs.gaps, set: on => { prefs.gaps = on; } }, slow: { on: () => prefs.slow, set: on => { prefs.slow = on; } }
  };
  function flip(name, say = true) { const one = switches[name]; one.set(!one.on()); keep(); pace(); paintLearn(); if (say) flash(`${w[name]} · ${one.on() ? w.on : w.turnedOff}`); }
  const jump = time => { if (!media) return; const end = media.duration(); seconds = Math.max(0, end ? Math.min(end - 0.1, time) : time); passed = null; if (loop && (seconds < loop.start - 0.3 || seconds > loop.end + 0.3)) loop = nowLine(); media.seek(seconds); pace(); paint(); paintSigns(); paintTime(); };
  const sentence = move => { const target = step(spoken, seconds, offset, move); if (target) { if (loop) loop = target; slowly = move === 0 && prefs.slow ? target : null; jump(target.start + 0.01); if (!looking) void video.play().catch(() => {}); } };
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
  /* 片尾到了（章节写着，或者最后一句说完、只剩最后两分钟），就把下一集递过来；真放完了由中间那块问 */
  const outro = all => { if (!all || !detail || !following() || seconds > all - 1) return false; const ending = chapters.findLast(one => OUTRO.test(one.title)); if (ending) return seconds >= ending.start && ending.start > all / 2; const last = spoken.at(-1); return !!last && !filling && seconds > last.end + offset + 1 && all - seconds < 120 && seconds > all / 2; };
  const intro = () => chapters.find(one => INTRO.test(one.title) && seconds >= one.start && seconds < one.end - 3);
  const actions = {
    close, mend, back: () => turn(''), play: toggle, previous: () => sentence(-1), again: () => sentence(0), next: () => sentence(1), full: () => fullscreen(!full), retry: () => load(episode, { from: seconds || null }),
    nextEpisode: () => { const one = following(); if (one) void load(one.id); }, replay: () => { note.hidden = true; jump(0); void video.play(); }, skip: () => { const one = intro(); if (one) jump(one.end); },
    mute: () => { prefs.muted = !prefs.muted; video.muted = prefs.muted; keep(); paintVolume(); }, speed: () => openMenu('speed'), subtitles: () => openMenu('subtitles'),
    useGoogle, otherTranslator: () => lookupHost.settings('translate'), noOffer: () => { declined = true; offer(false); },
    lines: () => openPanel('lines'), episodes: () => openMenu('episodes'), panel: () => openPanel('')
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

  /* ── 右侧：字幕列表。浮在画面上，画面不缩；操作条让到它旁边 ── */
  function openPanel(name) {
    panelName = name === panelName ? '' : name;
    root.classList.toggle('has-panel', !!panelName); panel.setAttribute('aria-hidden', String(!panelName));
    $('[data-vp=lines]').setAttribute('aria-pressed', String(!!panelName)); shut();
    if (panelName) { find.value = ''; paintPanel(); }
    place(); bar.draw();
  }
  function paintPanel() {
    panel.querySelector('h2').textContent = w.lines; $('.vp-find').hidden = false;
    const list = aligned.list();
    rows.innerHTML = list.map((one, at) => `<li><button type="button" data-line="${at}"><time>${clock(one.start + offset)}</time><span><b lang="${escape(axis?.language || study)}">${escape(one.text)}</b>${one.rows.map((text, row) => text && !others[row].hidden && text !== list[at - 1]?.rows[row] ? `<small lang="${escape(others[row].language)}">${escape(text)}</small>` : '').join('')}</span></button><button type="button" class="vp-btn vp-star" data-star="${at}" aria-pressed="${stars.get(one.text) === true}" aria-label="${escape(w.keepLine)}" title="${escape(w.keepLine)}">${svg('star')}</button></li>`).join('') || `<li class="vp-hint">${escape(w.noLines)}</li>`; lineList = list;
    if (list.length && filling) rows.insertAdjacentHTML('beforeend', `<li class="vp-hint">${escape(w.filling)}</li>`);
    at = -1; follow(true); sift();
  }
  let lineList = [];
  const plain = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  /* 搜台词：原文、译文里有的都算，只留下找到的那些 */
  function sift() {
    if (panelName !== 'lines') return;
    const word = plain(find.value); let found = 0;
    lineList.forEach((one, index) => { const on = !word || plain(one.text + '\0' + one.rows.join('\0')).includes(word); rows.children[index].hidden = !on; found += on; });
    let none = rows.querySelector('.vp-none'); if (!none) { none = document.createElement('li'); none.className = 'vp-hint vp-none'; none.textContent = w.noMatch; rows.append(none); } none.hidden = !word || found > 0;
    browsing = word ? Infinity : 0; if (!word) { at = -1; follow(true); }
  }
  find.addEventListener('input', sift, { signal });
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
    const kept = event.target.closest('[data-star]'); if (kept) { const one = lineList[Number(kept.dataset.star)]; void keepLine(one.text, meaning({ text: one.text, rows: one.rows })); return; }
    const line = event.target.closest('[data-line]');
    if (line) { if (!find.value) browsing = 0; jump(lineList[Number(line.dataset.line)].start + offset + 0.01); void video.play().catch(() => {}); }
  }, { signal });

  /* ── 从操作条弹出的菜单：速度；选集；声音和字幕 ── */
  const sounds = () => hlsAudio?.tracks.length ? [hlsAudio.tracks, hlsAudio.chosen] : [play.source.audio, play.source.chosen];
  /* 改勾哪几行、怎么排、每行什么样：一次只改一样，前一次改完再改下一次 */
  let queue = Promise.resolve();
  const wanting = () => lines.filter(one => !one.hidden).map(({ key, size, fade, peek }) => ({ key, size, fade, peek }));
  const revise = change => queue = queue.then(async () => {
    if (!play) return; const { session } = play, next = change(wanting()); if (!next) return;
    try { const data = await api('video_lines', { session, lines: next }); if (play?.session === session) setTracks(data); } catch (error) { toast?.(videoError(error, locale)); }
    repaintMenu(); host?.repaint();
  });
  function tick(key) { if (look.view === 'none') remember({ view: 'all' }); return revise(list => list.some(one => one.key === key) ? list.filter(one => one.key !== key) : [...list, { key }]); }
  const move = (key, to) => revise(list => { const from = list.findIndex(one => one.key === key); if (from < 0 || to < 0 || to >= list.length || to === from) return null; list.splice(to, 0, ...list.splice(from, 1)); return list; });
  /* 拖滑块时字幕当场跟着变，停手以后才存 */
  let restyling = 0;
  function restyle(key, change) { lines = lines.map(one => one.key === key ? { ...one, ...change } : one); place(); clearTimeout(restyling); restyling = setTimeout(() => void revise(list => list), 400); }
  /* 一行叫什么：语言，同一种语言有几条时再写是哪一条；自动翻译的写明 */
  const lineName = one => one.auto ? w.autoTo(languageName(one.language, locale)) : ((found, all) => found ? trackName(found, locale, all.indexOf(found)) + (found.automatic ? ` · ${w.automatic}` : '') : languageName(one.language, locale))(play.subtitles.find(item => item.id === one.key), play.subtitles);
  async function hear(value) { if (hlsAudio?.tracks.length) { hlsAudio.chosen = Number(value); hlsAudio.pick(Number(value)); } else await change({ stream: streamIndex, audio: Number(value) }); }
  /* 一种语言一组，同一种语言的几条排在一起；要学的、母语排前面，自动生成的排后面 */
  function grouped(list, role) {
    const groups = new Map();
    for (const one of list) { const key = baseOf(one.language) || one.label; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(one); }
    const order = role === 'audio' ? [] : [study, native].map(baseOf), rank = key => { const at = order.indexOf(key); return at < 0 ? order.length : at; };
    return [...groups].sort((a, b) => rank(a[0]) - rank(b[0])).map(([key, all]) => ({ name: key && all[0].language ? languageName(key, locale) : '', all: all.sort((a, b) => !!a.automatic - !!b.automatic) }));
  }
  /* 组名已经写了语言，里面只写各条不一样的地方 */
  function variant(one, name, index, many, kind) {
    const full = trackName(one, locale, index, kind), rest = full.split(' · '), own = rest[0] === name ? rest.slice(1).join(' · ') : full;
    return [own || (many ? w[kind](index + 1) : name || full), one.automatic ? w.automatic : ''].filter(Boolean).join(' · ');
  }
  const soundNow = () => { const [list, chosen] = sounds(), index = list.findIndex(one => one.id === chosen); return index < 0 ? '' : trackName(list[index], locale, index, 'audioTrack'); };
  const option = (value, label, on) => `<button type="button" role="menuitemradio" class="vp-item" data-pick="${escape(value)}" aria-checked="${on}">${escape(label)}</button>`;
  const head = (title, back = '') => `<header><button type="button" class="vp-btn" data-page="${escape(back)}" aria-label="${escape(w.back)}">${svg('back')}</button><h3>${escape(title)}</h3></header>`;
  function soundHTML() {
    const [all, chosen] = sounds();
    return head(w.audio) + `<div class="vp-group" data-group="audio">${grouped(all, 'audio').map(({ name: title, all: some }) => some.length === 1 && title ? option(some[0].id, trackName(some[0], locale, 0, 'audioTrack') + (some[0].plays ? '' : ` · ${some[0].codec}`), some[0].id === chosen)
      : `<section>${title ? `<h4>${escape(title)}</h4>` : ''}${some.map((one, index) => option(one.id, variant(one, title, index, some.filter(other => trackName(other, locale, 0, 'audioTrack') === title).length > 1, 'audioTrack') + (one.plays ? '' : ` · ${one.codec}`), one.id === chosen)).join('')}</section>`).join('')}</div>`;
  }
  const entry = (page, label, now = '') => `<button type="button" class="vp-entry" data-page="${escape(page)}"><span>${escape(label)}</span><b>${escape(now)}</b>${svg('open')}</button>`;
  const check = (key, label, on) => `<button type="button" role="menuitemcheckbox" class="vp-item" data-tick="${escape(key)}" aria-checked="${on}">${escape(label)}</button>`;
  const turnHTML = (name, on, label, key = '') => `<button type="button" role="switch" class="vp-entry" data-switch="${name}" aria-checked="${on}"><span>${escape(label)}</span>${key ? `<kbd>${escape(key)}</kbd>` : ''}<i></i></button>`;
  /* 这一行的样子：大小、深浅、平时藏不藏；不方便拖的也能在这里上下挪 */
  function styleHTML(key) {
    const list = ticked(), index = list.findIndex(one => one.key === key), one = list[index]; if (!one) return '';
    const slide = (name, label, min, max) => `<label class="vp-slide"><span>${escape(label)}</span><input type="range" data-style="${name}" min="${min}" max="${max}" value="${one[name]}" style="--vp-done:${(one[name] - min) / (max - min) * 100}%"><output>${one[name]}%</output></label>`;
    return head(lineName(one)) + slide('size', w.size, 30, 150) + slide('fade', w.opacity, 20, 100) + turnHTML('peek', one.peek === true, w.peek, 'V')
      + `<div class="vp-more"><button type="button" data-move="-1"${index ? '' : ' disabled'}>${escape(w.moveUp)}</button><button type="button" data-move="1"${index < list.length - 1 ? '' : ' disabled'}>${escape(w.moveDown)}</button><button type="button" data-tick="${escape(key)}">${escape(w.hideLine)}</button></div>`;
  }
  const spare = tag => play.subtitles.some(one => !one.graphic && one.language && baseOf(one.language) !== baseOf(tag));
  function translateHTML() { const on = new Set(lines.map(one => one.key)); return head(w.translateTo) + `<div class="vp-group">${[...new Set([native, ...TARGETS])].filter(spare).map(tag => check('auto:' + tag, languageName(tag, locale), on.has('auto:' + tag))).join('')}</div>`; }
  /* 有哪些字幕就列哪些：勾着的在上面，从上到下就是画面上的顺序，能拖；没勾的在下面，一种语言一组 */
  function subtitlesHTML() {
    const list = ticked(), on = new Set(list.map(one => one.key)), graphic = play.subtitles.filter(one => one.graphic), rest = play.subtitles.filter(one => !one.graphic && !on.has(one.id));
    const shownHTML = list.map(one => `<div class="vp-pick" data-key="${escape(one.key)}">${check(one.key, lineName(one), true)}<button type="button" class="vp-btn" data-page="line:${escape(one.key)}" aria-label="${escape(w.lineStyle)}" title="${escape(w.lineStyle)}">${svg('open')}</button>${list.length > 1 ? `<span class="vp-grip" data-grip aria-label="${escape(w.drag)}">${svg('grip')}</span>` : ''}</div>`).join('');
    const more = grouped(rest).map(({ name: title, all }) => all.length === 1 ? check(all[0].id, lineName({ key: all[0].id, language: all[0].language }), false) : `<section>${title ? `<h4>${escape(title)}</h4>` : ''}${all.map((one, index) => check(one.id, variant(one, title, index, all.filter(other => trackName(other, locale, 0) === title).length > 1, 'track'), false)).join('')}</section>`).join('');
    return `${sounds()[0].length ? entry('audio', w.audio, soundNow()) : ''}<div class="vp-shown" role="group" aria-label="${escape(w.shownLines)}">${shownHTML}</div>
      <div class="vp-group">${more}${spare(native) && !on.has('auto:' + native) ? check('auto:' + native, w.autoTo(languageName(native, locale)), false) : ''}</div>${TARGETS.some(spare) ? entry('translate', w.translateTo) : ''}
      ${silent() ? `<p class="vp-hint">${escape(w.noLookup(languageName(axis.language, locale)))}</p>` : ''}${graphic.length ? `<p class="vp-hint">${escape(graphic.map((one, index) => trackName(one, locale, index)).join('、'))}：${escape(w.graphic)}</p>` : ''}
      <div class="vp-group vp-views">${list.length > 1 ? turnHTML('first', look.view === 'first', w.views.first, host?.hotkeyName('cover') || '') : ''}${turnHTML('none', look.view === 'none', w.views.none)}</div>
      <div class="vp-more"><button type="button" data-tool="file">${escape(w.loadFile)}</button><button type="button" data-tool="link">${escape(w.loadLink)}</button><button type="button" data-tool="more">${escape(w.settings)}</button></div>
      <form class="vp-link" data-subtitle hidden><input type="url" autocomplete="off" spellcheck="false" placeholder="${escape(w.subtitleLink)}" aria-label="${escape(w.subtitleLink)}" required><button class="mg-btn">${escape(w.loadLink)}</button></form>`;
  }
  const episodesHTML = () => `<ol class="vp-episodes">${detail.episodes.map((one, at) => { const share = one.progress?.duration ? Math.min(100, one.progress.seconds / one.progress.duration * 100) : 0, { main, sub, lang } = episodeTitle(one, detail.work, locale), name = main || episodeName(one, detail.work, locale); return `<li><button type="button" data-episode="${escape(one.id)}"${one.id === episode ? ' aria-current="true"' : ''}>${name === w.episodeNumber(one.number) ? '' : `<time>${one.number ?? at + 1}</time>`}<span><b${main && lang ? ` lang="${lang}"` : ''}>${escape(name)}</b>${sub ? `<small class="vp-told">${escape(sub)}</small>` : ''}${share ? `<i class="vp-part" style="--part:${one.progress.finished ? 100 : share}%"></i>` : ''}</span></button></li>`; }).join('')}</ol>`;
  function menuHTML(name) {
    if (name === 'speed') return `<div class="vp-rates" role="radiogroup" aria-label="${escape(w.speed)}" data-group="speed">${SPEEDS.map(one => `<button type="button" role="radio" data-pick="${one}" aria-checked="${one === prefs.rate}">${one}×</button>`).join('')}</div>
      ${[['loop', 'R'], ['eachLine', 'P'], ['slow', 'W'], ['gaps', 'G']].map(([one, key]) => turnHTML(one, switches[one].on(), w[one], key)).join('')}`;
    if (name === 'episodes') return episodesHTML();
    return menuPage === 'audio' ? soundHTML() : menuPage === 'translate' ? translateHTML() : menuPage.startsWith('line:') && styleHTML(menuPage.slice(5)) || (menuPage = '', subtitlesHTML());
  }
  /* 菜单从自己那个按钮上面长出来：底边挨着按钮，水平对准它，靠边了才往里挪；内容变多只往上长，长到顶了在里面滚。
     字幕不动。菜单会压到字幕时先收窄到字幕旁边，收不下才盖住（盖住的那一块字幕不透出来） */
  const NEAR = 10, EDGE = 16, NARROW = 264;
  function putMenu() {
    const anchor = $(`.vp-row [data-vp=${menuName}]`).getBoundingClientRect(), edge = stage.getBoundingClientRect(), by = zoom(), end = edge.right - (panelName ? wideOf(panel) : 0) - EDGE, middle = anchor.left + anchor.width / 2, bottom = anchor.top - NEAR;
    menu.style.maxHeight = (bottom - edge.top - 56) / by + 'px'; menu.style.width = '';
    let width = menu.offsetWidth * by, left = Math.max(edge.left + EDGE, Math.min(end - width, middle - width / 2)); const right = left + width, top = bottom - menu.offsetHeight * by;
    const taken = look.view === 'none' ? 0 : Math.max(0, ...captions.filter(box => box.top + box.height > top && box.top < bottom && box.left < right && box.left + box.width > left).map(box => box.left + box.width + 12));
    if (taken && right - taken >= NARROW * by && taken < anchor.left) { left = taken; width = right - taken; menu.style.width = width / by + 'px'; }
    menu.style.left = (left - edge.left) / by + 'px'; menu.style.bottom = (edge.bottom - bottom) / by + 'px'; menu.style.transformOrigin = `${(middle - left) / by}px calc(100% + ${NEAR}px)`;
    const height = menu.offsetHeight * by; lookupHost.hole({ left, right: left + width, top: bottom - height, bottom });
  }
  function openMenu(name) {
    if (menuName === name && !menu.hidden) { shut(); return; }
    if (!play) return;
    shut(); menuName = name; menuPage = ''; menu.dataset.menu = name; menu.innerHTML = menuHTML(name); menu.hidden = false; putMenu();
    $(`.vp-row [data-vp=${name}]`).setAttribute('aria-expanded', 'true');
    const now = menu.querySelector('[aria-current], [aria-checked=true]') || menu.querySelector('button'); if (name === 'episodes') now?.scrollIntoView({ block: 'center' }); now?.focus({ preventScroll: true });
    wake();
  }
  function shut() { if (menu.hidden) return; menu.hidden = true; lookupHost.hole(null); const owner = $(`.vp-row [data-vp=${menuName}]`); owner?.removeAttribute('aria-expanded'); owner?.focus({ preventScroll: true }); }
  const repaintMenu = () => {
    if (menu.hidden || dragged) return;
    /* 重画以后键盘还停在原来那一项上 */
    const was = document.activeElement, key = menu.contains(was) ? was.dataset.tick || was.dataset.switch || was.dataset.page : null, at = key === null ? -1 : [...menu.querySelectorAll('button')].indexOf(was), top = menu.scrollTop, link = menu.querySelector('[data-subtitle]:not([hidden]) input')?.value;
    menu.innerHTML = menuHTML(menuName); putMenu(); menu.scrollTop = top;
    if (link !== undefined) { const form = menu.querySelector('[data-subtitle]'); if (form) { form.hidden = false; form.querySelector('input').value = link; } }
    if (at >= 0) ([...menu.querySelectorAll('button')].find(one => key && [one.dataset.tick, one.dataset.switch, one.dataset.page].includes(key)) || menu.querySelectorAll('button')[at] || menu.querySelector('button'))?.focus({ preventScroll: true });
  };
  /* 进二级页、退回来 */
  function turn(page) { const was = menuPage; menuPage = page; repaintMenu(); menu.scrollTop = 0; (page ? menu.querySelector('.vp-item[aria-checked=true]') : [...menu.querySelectorAll('[data-page]')].find(one => one.dataset.page === was) || menu.querySelector('button'))?.focus({ preventScroll: true }); }
  /* 拖动排顺序：拿住右边的把手上下拖，别的行让开，松手才算 */
  let dragged = null;
  menu.addEventListener('pointerdown', down => {
    const grip = down.target.closest('[data-grip]'); if (!grip || down.button) return;
    down.preventDefault(); grip.setPointerCapture(down.pointerId);
    const row = grip.closest('.vp-pick'), all = [...row.parentElement.children], from = all.indexOf(row), high = all[1].offsetTop - all[0].offsetTop, by = zoom(); let to = from;
    dragged = row; row.classList.add('is-held');
    const slide = event => {
      const far = Math.max(-from * high, Math.min((all.length - 1 - from) * high, (event.clientY - down.clientY) / by)); to = from + Math.round(far / high);
      all.forEach((one, at) => { one.style.translate = one === row ? `0 ${far}px` : at > from && at <= to ? `0 ${-high}px` : at < from && at >= to ? `0 ${high}px` : ''; });
    };
    const drop = event => { removeEventListener('pointermove', slide); removeEventListener('pointerup', drop); removeEventListener('pointercancel', drop); dragged = null; row.classList.remove('is-held'); if (event.type === 'pointerup' && to !== from) void move(row.dataset.key, to); else repaintMenu(); };
    for (const [name, run] of [['pointermove', slide], ['pointerup', drop], ['pointercancel', drop]]) addEventListener(name, run, { signal });
  }, { signal });
  menu.addEventListener('input', event => {
    const name = event.target.dataset.style; if (!name) return; const { min, max, value } = event.target;
    event.target.style.setProperty('--vp-done', (value - min) / (max - min) * 100 + '%'); event.target.nextElementSibling.textContent = value + '%'; restyle(menuPage.slice(5), { [name]: Number(value) });
  }, { signal });
  async function subtitle(params) {
    try { const data = await api('video_subtitle', { session: play.session, ...params }); setTracks(data); toast?.(w.loaded(data.loaded || w.own)); repaintMenu(); host?.repaint(); }
    catch (error) { toast?.(videoError(error, locale)); }
  }
  let offsetTimer = 0;
  function shift(next, quiet = false) {
    offset = next; shown = null; paint(); signKey = ''; paintSigns(); clearTimeout(offsetTimer);
    if (!quiet) { flash(`${w.offset} ${w.seconds(formatOffset(Math.round(offset * 1000)))}`); host?.repaint(); }
    offsetTimer = setTimeout(() => void api('video_offset', { id, offsetMs: Math.round(offset * 1000) }).catch(() => {}), 300);
  }
  const rate = value => { prefs.rate = value; slowly = null; pace(); keep(); paintLearn(); };
  async function change(params) { const from = seconds, paused = video.paused; try { play.source = await api('video_switch', { session: play.session, ...params }); await start(play.source, from); if (paused) video.pause(); } catch (error) { toast?.(videoError(error, locale)); } }
  menu.addEventListener('click', async event => {
    const pick = event.target.closest('[data-pick]'), tool = event.target.closest('[data-tool]')?.dataset.tool, key = event.target.closest('[data-tick]')?.dataset.tick, step = event.target.closest('[data-move]')?.dataset.move, other = event.target.closest('[data-episode]')?.dataset.episode;
    if (key) { event.target.closest('[data-tick]').setAttribute('aria-busy', 'true'); void tick(key); }
    if (step) { const line = menuPage.slice(5); void move(line, ticked().findIndex(one => one.key === line) + Number(step)); }
    if (other) { shut(); if (other !== (opening?.which || episode)) void load(other); }
    const page = event.target.closest('[data-page]')?.dataset.page, turned = event.target.closest('[data-switch]')?.dataset.switch;
    if (page !== undefined) turn(page);
    if (turned === 'peek') { const line = menuPage.slice(5); void revise(list => list.map(one => one.key === line ? { ...one, peek: !one.peek } : one)); }
    else if (['first', 'none'].includes(turned)) view(look.view === turned ? 'all' : turned);
    else if (turned) flip(turned, false);
    if (pick) {
      const group = pick.parentElement.dataset.group, value = pick.dataset.pick;
      if (group === 'speed') rate(Number(value));
      if (group === 'audio') { await hear(value); repaintMenu(); }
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
    const slide = (one, name, label, min, max) => ({ kind: 'range', name: name + '-' + one.key, label, value: one[name], min, max, step: 1, set: value => restyle(one.key, { [name]: value }) });
    return [
      { title: w.tracks, items: [...(list.length ? [select('audio', w.audio, list.map((one, index) => [one.id, trackName(one, locale, index, 'audioTrack')]), chosen, value => void hear(value))] : []),
        ...(play.qualities.length > 1 ? [select('quality', w.quality, play.qualities.map((one, index) => [index, one || String(index + 1)]), streamIndex, value => { streamIndex = Number(value); hlsAudio = null; void change({ stream: streamIndex, audio: play.source.chosen }); })] : []),
        { kind: 'buttons', buttons: [{ label: w.arrangeLines, run: () => { lookupHost.closeMenu(); if (menu.hidden || menuName !== 'subtitles') openMenu('subtitles'); } }] }, number('offset', w.offsetLabel, offset, -600, 600, 0.1, value => shift(value, true))] },
      { title: w.display, items: [select('view', w.viewLabel, VIEWS.map(one => [one, w.views[one]]), look.view, view), select('place', w.placeLabel, Object.entries(w.places), look.place, value => remember({ place: value })), select('back', w.backLabel, Object.entries(w.backs), look.back, value => remember({ back: value })),
        ...(study === 'en' ? [{ kind: 'check', name: 'phonetics', label: w.phonetics, value: prefs.phonetics, set: value => { prefs.phonetics = value; keep(); host?.phonetics(value); } }] : []), { kind: 'buttons', buttons: [{ label: w.placeReset, run: () => remember({ lift: 0 }) }] }] },
      ...ticked().map(one => ({ title: lineName(one), items: [slide(one, 'size', w.size, 30, 150), slide(one, 'fade', w.opacity, 20, 100), { kind: 'check', name: 'peek-' + one.key, label: w.peek, value: one.peek === true, set: value => void revise(list => list.map(item => item.key === one.key ? { ...item, peek: value } : item)) }] })),
      { title: w.playing, items: [select('rate', w.speed, SPEEDS.map(one => [one, one + '×']), prefs.rate, value => rate(Number(value))), { kind: 'check', name: 'eachLine', label: w.eachLine, value: prefs.eachLine, set: value => { prefs.eachLine = value; keep(); paintLearn(); } }, { kind: 'check', name: 'goOn', label: w.pauseOnLookup, value: prefs.goOn, set: value => { prefs.goOn = value; keep(); } }] }
    ];
  }

  /* ── 画面走动 ── */
  const paintTime = () => {
    const all = media?.duration() || 0; $('.vp-time').textContent = all ? '−' + clock(all - seconds) : clock(seconds);
    if (!dragging) { seek.value = all ? seconds / all * 1000 : 0; if (root.classList.contains('is-awake')) bar.draw(); }
    seek.setAttribute('aria-valuetext', clock(seconds)); $('.vp-skip').hidden = !intro(); $('.vp-following').hidden = !outro(all);
  };
  const paintVolume = () => { const on = !prefs.muted && prefs.volume > 0, control = $('[data-vp=mute]'); control.innerHTML = svg(on ? 'volume' : 'muted'); control.setAttribute('aria-label', on ? w.mute : w.unmute); const slider = $('.vp-volume'); slider.value = on ? prefs.volume * 100 : 0; slider.style.setProperty('--vp-done', slider.value + '%'); };
  const paintPlay = () => { const control = $('.vp-play'), label = video.paused ? w.play : w.pause; control.innerHTML = svg(video.paused ? 'play' : 'pause'); control.setAttribute('aria-label', label); control.title = label; root.classList.toggle('is-paused', video.paused); host?.layout({ reveal: video.paused }); };
  let frameId = 0;
  const run = () => {
    if (video.paused || closed) return;
    if (!video.seeking && media) {
      seconds = video.currentTime;
      /* 每句停一下：这一句说完、还没换下一句时停 */
      if (prefs.eachLine && !loop && shown?.next.end && seconds >= shown.next.end + offset - 0.04 && passed !== shown.key) { passed = shown.key; video.pause(); return; }
      /* 循环这一句：说完停一小口气，从头再来 */
      if (loop && seconds >= loop.end + 0.25) { const back = loop; slowly = prefs.slow ? back : null; jump(back.start + 0.01); loop = back; frameId = requestAnimationFrame(run); return; }
      pace(); paint(); paintSigns();
    }
    frameId = requestAnimationFrame(run);
  };
  video.addEventListener('timeupdate', () => {
    if (!media || video.seeking) return;
    seconds = video.currentTime; if (!video.paused) paint(); paintTime(); save(); bar.pass();
    /* 没有封面的（链接、本地文件）拿放了一会儿的一帧当封面 */
    if (play.needsCover && seconds > 8 && !video.paused) { play.needsCover = false; void frame(video, 640, 0.8).then(toData).then(data => data && api('video_cover', { id, data })).catch(() => {}); }
  }, { signal });
  video.addEventListener('play', () => { paintPlay(); cancelAnimationFrame(frameId); run(); wake(); }, { signal });
  video.addEventListener('pause', () => { paintPlay(); save(true); still(); wake(); }, { signal });
  video.addEventListener('durationchange', paintTime, { signal });
  /* 停着的时候跳到别处，字幕也跟过去 */
  video.addEventListener('seeked', () => { if (!video.paused || !media) return; seconds = video.currentTime; paint(); paintSigns(); paintTime(); }, { signal });
  for (const name of ['waiting', 'seeking']) video.addEventListener(name, () => root.classList.add('is-loading'), { signal });
  for (const name of ['playing', 'seeked', 'canplay']) video.addEventListener(name, () => { root.classList.remove('is-loading', 'is-opening'); if (name !== 'canplay') unfreeze(); }, { signal });
  video.addEventListener('ended', () => { save(true); const one = following(); say('', `<div class="vp-tools">${one ? `<button type="button" class="mg-btn-primary" data-vp="nextEpisode">${escape(w.nextEpisode)} · ${escape(part(one) || one.title)}</button>` : ''}<button type="button" class="mg-btn" data-vp="replay">${escape(w.replay)}</button></div>`); over = true; note.classList.add('is-over'); }, { signal });
  /* 放完以后又往回走（拖进度、上一句、按播放），「从头再看」就收起 */
  for (const name of ['seeking', 'play']) video.addEventListener(name, () => { if (over) { over = false; note.hidden = true; } }, { signal });
  seek.addEventListener('input', () => { dragging = true; const all = media?.duration() || 0; bar.draw(seek.value / 1000 * all); $('.vp-time').textContent = '−' + clock(all - seek.value / 1000 * all); }, { signal });
  seek.addEventListener('change', () => { dragging = false; jump(seek.value / 1000 * (media?.duration() || 0)); }, { signal });
  $('.vp-volume').addEventListener('input', event => { prefs.volume = event.target.value / 100; prefs.muted = false; video.volume = prefs.volume; video.muted = false; keep(); paintVolume(); }, { signal });
  /* 操作条：动一下鼠标、按一下键就出来，放着不动三秒收起；停着的时候一直在，查词时让开 */
  function awake(on) { const was = root.classList.contains('is-awake'); root.classList.toggle('is-awake', on); if (on && !was) bar.draw(); }
  function wake() { awake(true); clearTimeout(waking); waking = setTimeout(() => { if (!video.paused && menu.hidden && !dragging) awake(false); }, 3000); }
  root.addEventListener('pointermove', event => { host?.hover(event.clientX, event.clientY); wake(); }, { signal });
  root.addEventListener('pointerleave', () => { if (!video.paused && menu.hidden && !dragging) { clearTimeout(waking); waking = setTimeout(() => awake(false), 600); } }, { signal });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
    /* 和游戏里同一批热键，用户改过的照用 */
    const hot = { menu: () => lookupHost.settings('video'), cover: () => view(look.view === 'all' && ticked().length > 1 ? 'first' : 'all'), log: () => openPanel('lines') }[host?.hotkey(event)];
    if (hot) { event.preventDefault(); void hot(); return; }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target.closest?.('input:not([type=range]):not([type=checkbox]),textarea') && event.key !== 'Escape') return;
    if (event.key === 'Escape') { event.preventDefault(); if (!menu.hidden) { if (menuPage) actions.back(); else shut(); } else if (panelName) openPanel(''); else if (full) void fullscreen(false); else void close(); return; }
    const inMenu = !menu.hidden && menu.contains(event.target);
    if (inMenu && ['ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); const all = [...menu.querySelectorAll('button,input')].filter(one => one.offsetParent), index = all.indexOf(event.target); all[(index + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); return; }
    if ((inMenu || panel.contains(event.target)) && [' ', 'Enter'].includes(event.key) || event.target.matches?.('button') && event.key === 'Enter') return;
    const volume = move => { prefs.volume = Math.max(0, Math.min(1, prefs.volume + move)); prefs.muted = false; video.volume = prefs.volume; video.muted = false; keep(); paintVolume(); };
    const keys = { ' ': toggle, k: toggle, a: () => sentence(-1), s: () => sentence(0), d: () => sentence(1), ArrowLeft: () => jump(seconds - 5), ArrowRight: () => jump(seconds + 5), ArrowUp: () => volume(0.05), ArrowDown: () => volume(-0.05), f: () => fullscreen(!full), r: () => flip('loop'), p: () => flip('eachLine'), g: () => flip('gaps'), w: () => flip('slow'), v: peek, e: saveNow, m: actions.mute, c: actions.subtitles, l: actions.lines, '[': () => shift(Math.round(offset * 10 - 1) / 10), ']': () => shift(Math.round(offset * 10 + 1) / 10) };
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
  paintPlay(); paintVolume(); paintTime(); paintLearn(); wake();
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
