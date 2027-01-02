// SPDX-License-Identifier: GPL-3.0-or-later
/* 影视：在库的影视分区里（video-library.js）是切换旁边那一排入口，「原创」主题下是单独一页，画的是同一块。
   分区里接着看和片单由库来画（ctx.compact），这里只留贴链接、打开文件、各种来源、提示和组件。
   上面一个框贴链接就播，旁边打开文件、文件夹、连服务器；下面是接着看（上次停下的画面，点一下从那里继续）和片单。
   各种来源在这里翻目录、搜索：一页一页取，滚远了的海报卸掉，翻走就取消；点开看介绍不进库，加入或真的看过才进。
   这一块在库重画时原样搬过去（正在打的字、翻到哪里都还在），真的离开了才收掉。 */
import { openPlayer, onDrop } from './video-player.js';
import { videoWords, videoError, clock } from './video-i18n.js';
import { VIDEO_PREFIX, itemKey, videoItem } from './library-items.js';
import { episodeTitle } from './episode-title.js';
import { pageNav } from './page-nav.js';

if (typeof document !== 'undefined' && !document.querySelector('link[data-video]')) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('./video.css', import.meta.url).href; link.dataset.video = ''; document.head.append(link); }
export const VIDEO_LINK = /^https?:\/\/\S+$/i, VIDEO_FILE = /\.(mp4|m4v|webm|mkv|mov|ts|m2ts|avi|m3u8?)$/i;
const SERVER = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="6" rx="2"/><rect x="4" y="13" width="16" height="6" rx="2"/><path d="M7.500 8h.01M7.500 16h.01"/></svg>', PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.500v13M5.500 12h13"/></svg>';
const FOLDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.500 7.500a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
const RECENT = 6, LONGEST = 100, POSTER = 320;

/* 一张图缩到要显示的大小，返回 jpeg 的 data URL；读不了的返回空 */
export async function shrink(data, width) {
  try {
    const bitmap = await createImageBitmap(await (await fetch(data)).blob()), scale = Math.min(1, width / bitmap.width), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch { return ''; }
}

/* ── 弹窗：连服务器、选一季、装组件，都用这一个壳 ── */
export function dialogOf(title, body, footer, esc) {
  const dialog = document.createElement('dialog');
  dialog.className = 'vh-dialog'; dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<form><h2>${esc(title)}</h2>${body}<p class="vh-error" role="alert"></p><footer>${footer}</footer></form>`;
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('[data-cancel]')) dialog.close(); });
  document.body.append(dialog); dialog.showModal();
  return dialog;
}
/* 加来源：每一种要填什么不一样，放在同一个弹窗里。replace：登录过期的那一条，重新登录后库里的作品照旧接得上，只列同一类（protocol） */
export function connectServer({ api, invoke, locale, esc }, { replace = '', protocol = '', onDone }) {
  const w = videoWords(locale), servers = [['jellyfin', 'Jellyfin'], ['emby', 'Emby']], dav = [['video-dav', 'WebDAV']], title = replace ? w.reconnect : w.addServer;
  const kinds = replace ? protocol === 'video-dav' ? dav : servers : [...servers, ...dav, ['video-list', 'M3U'], ['video-service', w.service], ['page', w.webPage]];
  const HINTS = { 'video-dav': w.davHint, 'video-list': w.listHint, 'video-service': w.serviceHint, page: w.pageHint }, NOTES = { 'video-list': w.listNote, 'video-service': w.serviceNote, page: w.pageNote };
  const dialog = dialogOf(title, `<div class="mg-seg" role="radiogroup" aria-label="${esc(title)}"${kinds.length > 1 ? '' : ' hidden'}>${kinds.map(([key, name], at) => `<button type="button" role="radio" data-protocol="${key}" aria-checked="${!at}">${esc(name)}</button>`).join('')}</div>
    <p data-note hidden></p><label><span data-label>${esc(w.address)}</span><span class="vh-address"><input name="address" autocomplete="off" spellcheck="false" required><button type="button" class="mg-btn" data-choose hidden>${esc(w.choose)}</button></span></label><p class="vh-warn" hidden>${esc(w.insecure)}</p>
    <div class="vh-login"><label><span>${esc(w.username)}</span><input name="username" autocomplete="off" spellcheck="false"></label><label><span>${esc(w.password)}</span><input name="password" type="password" autocomplete="off"></label><p data-kept></p></div>`,
  `<button type="button" class="mg-btn" data-cancel>${esc(w.cancel)}</button><button class="mg-btn-primary"></button>`, esc);
  const form = dialog.querySelector('form'), submit = form.querySelector('.mg-btn-primary'), warn = form.querySelector('.vh-warn'), kind = () => form.querySelector('[data-protocol][aria-checked=true]').dataset.protocol;
  const paint = () => {
    const now = kind(), login = ['jellyfin', 'emby', 'video-dav'].includes(now), address = form.address.value.trim(), note = form.querySelector('[data-note]');
    form.querySelector('.vh-login').hidden = !login; form.username.required = login && now !== 'video-dav'; form.username.placeholder = now === 'video-dav' ? w.optional : '';
    form.querySelector('[data-kept]').textContent = now === 'video-dav' ? w.keptHere : w.kept; note.textContent = NOTES[now] || ''; note.hidden = !NOTES[now];
    form.querySelector('[data-label]').textContent = login ? w.address : w.link; form.address.placeholder = HINTS[now] || w.addressHint; form.querySelector('[data-choose]').hidden = now !== 'video-list' || !invoke;
    submit.textContent = now === 'page' ? w.openPage : w.connect; warn.hidden = !login || !address || /^https:/i.test(address);
  };
  paint();
  form.address.addEventListener('input', paint);
  form.addEventListener('click', event => {
    if (event.target.closest('[data-choose]')) { void invoke('pick_patch_file', { title: w.choose, directory: '' }).then(file => { if (file) { form.address.value = file; paint(); } }, () => {}); return; }
    const pick = event.target.closest('[data-protocol]'); if (!pick) return;
    form.querySelectorAll('[data-protocol]').forEach(one => one.setAttribute('aria-checked', String(one === pick))); form.querySelector('.vh-error').textContent = ''; paint();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = form.querySelector('.vh-error'), now = kind(), address = form.address.value.trim();
    if (now === 'page') { if (!VIDEO_LINK.test(address)) { error.textContent = videoError('VIDEO_LINK_ADDRESS', locale); return; } dialog.close(); onDone({ page: address }); return; }
    submit.disabled = true; submit.textContent = w.connecting; error.textContent = '';
    const login = form.querySelector('.vh-login').hidden ? {} : { username: form.username.value, password: form.password.value, allowHttp: true };
    try {
      const added = await api('video_servers', { operation: 'connect', protocol: now, address, name: w.service, ...login, ...(replace ? { replace } : {}) });
      dialog.close(); onDone({ connection: added.id, protocol: added.protocol, name: added.name });
    } catch (failure) { error.textContent = videoError(failure, locale); submit.disabled = false; paint(); }
  });
}
/* 本地文件挪了地方：重新选，进度和存过的词都还在 */
export async function relocate({ api, invoke, locale, toast }, id, folder = false) {
  const w = videoWords(locale), path = folder ? (await invoke('pick_directories', { multiple: false, initial: null }).catch(() => null))?.[0] : await invoke('pick_patch_file', { title: w.relocate, directory: '' }).catch(() => null);
  if (!path) return false;
  try { await api('video_open_local', { id, path }); return true; } catch (error) { toast(videoError(error, locale)); return false; }
}
/* 装（或更新）网页视频组件，装完返回 true。这里只问和报进度，下载和核对都在服务里 */
export async function installComponent({ api, locale, esc }) {
  const w = videoWords(locale), { megabytes } = await api('video_component');
  return new Promise(resolve => {
    const dialog = dialogOf(w.component, `<p class="vh-say" role="status">${esc(w.componentAsk(megabytes))}</p><i class="vh-meter" hidden><i></i></i>`, `<button type="button" class="mg-btn" data-cancel>${esc(w.cancel)}</button><button class="mg-btn-primary">${esc(w.download)}</button>`, esc);
    let done = false;
    dialog.addEventListener('close', () => resolve(done));
    dialog.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const submit = dialog.querySelector('.mg-btn-primary'), meter = dialog.querySelector('.vh-meter'), error = dialog.querySelector('.vh-error');
      submit.disabled = true; error.textContent = ''; meter.hidden = false;
      try {
        let now = await api('video_component', { operation: 'install' });
        while (now.job?.state === 'working' && dialog.isConnected) {
          const share = now.job.total ? Math.min(1, now.job.received / now.job.total) : 0;
          meter.firstChild.style.width = share * 100 + '%'; dialog.querySelector('.vh-say').textContent = w.downloading(Math.round(share * 100));
          await new Promise(next => setTimeout(next, 400)); now = await api('video_component');
        }
        if (!dialog.isConnected) return;
        if (now.job?.state === 'failed') throw Error(now.job.problem);
        done = true; dialog.close();
      } catch (failure) { error.textContent = videoError(failure, locale); submit.disabled = false; meter.hidden = true; dialog.querySelector('.vh-say').textContent = w.componentAsk(megabytes); }
    });
  });
}
/* 贴一条链接（id：给过期的那一集换一条）。是网页又没有组件时先问要不要装，装好接着开 */
export async function openLink(ctx, params) {
  const title = videoWords(ctx.locale).untitled;
  try { return await ctx.api('video_open_link', { title, ...params }); }
  catch (error) { if (error?.message !== 'VIDEO_PAGE_COMPONENT') throw error; return await installComponent(ctx) ? ctx.api('video_open_link', { title, ...params }) : null; }
}

/* ── 这一块 ── ctx: { api, invoke, locale, esc, toast, openDetail(id), refresh(), hint } */
class Watch {
  constructor(ctx) {
    this.ctx = ctx; this.w = videoWords(ctx.locale); this.life = new AbortController();
    this.items = []; this.servers = []; this.component = null; this.resume = []; this.form = 'all';
    this.from = null; this.trail = []; this.query = ''; this.turn = 0; this.serial = 0;
    const { esc } = ctx, { w } = this, root = this.root = document.createElement('div');
    root.className = 'vh';
    root.innerHTML = `<div class="vh-home"><div class="vh-start"><form class="vh-paste"><input type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="${esc(w.paste)}" aria-label="${esc(w.paste)}"><button class="mg-btn-primary">${esc(w.play)}</button></form><div class="vh-ways"></div></div>
      <p class="vh-error" role="alert"></p><div class="vh-lists"></div></div><div class="vh-browse" hidden></div>`;
    this.home = root.querySelector('.vh-home'); this.lists = root.querySelector('.vh-lists'); this.shop = root.querySelector('.vh-browse');
    this.listen(); this.watchPosters(); void this.load();
  }
  update(items, ctx) { Object.assign(this.ctx, ctx); this.items = items.map(one => one.video ? { ...one.video, key: itemKey(one), bookId: one.bookId } : null).filter(Boolean); this.paint(); }
  get known() { return new Map(this.items.map(one => [one.id, one])); }

  async load() {
    const { api } = this.ctx, [list, component] = await Promise.all([api('video_servers').catch(() => ({ servers: [] })), api('video_component').catch(() => null)]);
    if (this.dead) return;
    this.servers = list.servers; this.component = component; this.paint(); void this.names();
    if (!this.servers.length) return;
    this.resume = (await api('video_resume', { view: 'resume' }).catch(() => ({ items: [] }))).items;
    if (!this.dead) this.paint();
  }

  /* ── 接着看、片单 ── */
  picture(src, title) { const { esc } = this.ctx; return `<span class="vh-cover">${src ? `<img src="${esc(src)}" alt="" draggable="false">` : `<span>${esc(title)}</span>`}</span>`; }
  paint() {
    if (this.dead) return;
    const { esc } = this.ctx, { w } = this;
    const button = (attrs, label) => `<button type="button" class="mg-btn" ${attrs}>${esc(label)}</button>`;
    /* 连上的服务器是可以进去逛的地方，和左边那几个「打开、添加」分开放，带图标和一个亮着的点 */
    const linked = (attrs, label) => `<button type="button" class="vh-linked" ${attrs} aria-description="${esc(w.signedIn)}">${SERVER}<span>${esc(label)}</span><i aria-hidden="true"></i></button>`;
    const inside = this.servers.map(one => linked(`data-server="${esc(one.id)}"`, one.name)).join('');
    const ways = button('data-way="file"', w.file) + button('data-way="folder"', w.folder) + `<button type="button" class="mg-btn vh-add" data-way="server">${PLUS}<span>${esc(w.addServer)}</span></button>` + (inside ? `<span class="vh-servers">${inside}</span>` : '');
    const place = this.root.querySelector('.vh-ways'); if (place.dataset.html !== ways) { place.dataset.html = ways; place.innerHTML = ways; }
    const recent = this.items.filter(one => one.openedAt).sort((a, b) => b.openedAt - a.openedAt);
    /* 片单按最近动过的排；接着看的在上面已经有了，这里还是整部整部地列全 */
    const all = [...this.items].sort((a, b) => Math.max(b.openedAt || 0, b.addedAt) - Math.max(a.openedAt || 0, a.addedAt)), kinds = ['anime', 'series', 'film'].filter(kind => all.some(one => one.form === kind));
    if (this.form !== 'all' && !kinds.includes(this.form)) this.form = 'all';
    const mine = this.form === 'all' ? all : all.filter(one => one.form === this.form);
    const share = one => one.seconds && one.left ? one.seconds / (one.seconds + one.left) : 0;
    /* 卡片窄，只放原文那一行 */
    const { locale } = this.ctx, line = text => text ? `<small class="vh-part">${esc(text)}</small>` : '', named = one => one.episodes > 1 || Number.isFinite(one.number) ? episodeTitle({ id: one.episode, number: one.number, title: one.episodeTitle }, { source: one.source, info: { titles: one.titles } }, locale).main || (Number.isFinite(one.number) || one.episodeTitle === one.title ? '' : one.episodeTitle) : '';
    const now = recent.slice(0, RECENT).map(one => `<div class="vh-still"><button type="button" class="vh-card" data-play="${esc(one.id)}">${this.picture(one.still || one.cover, one.title)}<i class="vh-meter"><i style="width:${(share(one) * 100).toFixed(1)}%"></i></i><b>${esc(one.title)}</b>${line(named(one))}<small>${esc([Number.isFinite(one.number) ? w.episodeNumber(one.number) : '', one.left ? w.left(clock(one.left)) : ''].filter(Boolean).join(' · ') || w.watched)}</small></button>${one.source === 'link' ? `<button type="button" class="vh-drop" data-drop="${esc(one.id)}" aria-label="${esc(w.remove)}" title="${esc(w.remove)}">${CLOSE}</button>` : ''}</div>`);
    const remote = this.resume.slice(0, Math.max(0, RECENT - now.length)).map((one, at) => `<div class="vh-still"><button type="button" class="vh-card" data-resume="${at}"${one.image ? ` data-poster="${esc(one.image)}" data-connection="${esc(one.connection)}"` : ''}>${this.picture('', one.title)}<i class="vh-meter"><i style="width:${one.duration ? (one.seconds / one.duration * 100).toFixed(1) : 0}%"></i></i><b>${esc(one.title)}</b>${line(episodeTitle({ id: one.id, number: one.number, title: one.episode }, { source: 'server', info: null }, locale).main)}<small>${esc([Number.isFinite(one.number) ? w.episodeNumber(one.number) : '', w.fromServer(one.server)].filter(Boolean).join(' · '))}</small></button></div>`);
    const state = one => one.started ? one.episodes > 1 ? w.atEpisode(one.at) : one.left ? w.left(clock(one.left)) : w.watched : one.episodes > 1 ? w.episodeCount(one.episodes) : w.unwatched;
    const hint = this.ctx.hint?.(), compact = !!this.ctx.compact;
    const html = (hint ? `<p class="vh-hint"><span>${esc(w.sameShow(hint.title, hint.intoTitle))}</span>${button(`data-join="${esc(hint.id)}" data-into="${esc(hint.into)}"`, w.group)}${button(`data-apart="${esc(hint.id)}"`, w.apart)}</p>` : '')
      + (!compact && now.length || remote.length ? `<section><h3>${esc(w.keepWatching)}</h3><div class="vh-stills">${compact ? '' : now.join('')}${remote.join('')}</div></section>` : '')
      + (!compact && all.length ? `<section><h3>${esc(w.mine)}${kinds.length > 1 ? `<span class="mg-seg" role="radiogroup" aria-label="${esc(w.mine)}">${['all', ...kinds].map(kind => `<button type="button" role="radio" data-form="${kind}" aria-checked="${kind === this.form}">${esc(w.forms[kind])}</button>`).join('')}</span>` : ''}</h3>
        <div class="vh-mine">${mine.map(one => `<button type="button" class="vh-card" data-open-book="${esc(one.bookId)}" draggable="true" data-drag="${esc(one.key)}" aria-label="${esc(one.title)}">${this.picture(one.cover || one.still, one.title)}<b>${esc(one.title)}</b><small>${esc(state(one))}</small></button>`).join('')}</div></section>` : '')
      + (this.component?.installed ? `<p class="vh-foot"><span>${esc(w.component + ' ' + this.component.version)}</span><button type="button" data-component="install">${esc(w.update)}</button><button type="button" data-component="remove">${esc(w.uninstall)}</button></p>` : '');
    this.root.classList.toggle('is-compact', compact);
    this.root.classList.toggle('is-empty', !compact && !all.length && !remote.length);
    if (this.drawn === html) return;
    this.drawn = html; this.lists.innerHTML = html;
    for (const card of this.lists.querySelectorAll('[data-poster]')) this.near.observe(card);
  }

  /* ── 打开 ── */
  oops(error) { if (error?.message !== 'VIDEO_CANCELLED') this.ctx.toast(videoError(error, this.ctx.locale)); }
  play(id, episode = '') {
    if (this.player || this.dead) return;
    const { api, invoke, locale, toast } = this.ctx;
    this.player = openPlayer({ api, invoke, locale, toast, id, episode, onClose: () => { this.player = null; this.ctx.refresh(); } });
  }
  /* 新加进来的本地文件和链接：认出了片名就去查一次资料，查到了刷新 */
  /* 各集的标题在后面慢慢补：最近动过的几部，补到了才重画 */
  async names(id = '') { const { changed } = await this.ctx.api('video_titles', { ...(id ? { id } : {}), locale: this.ctx.locale }).catch(() => ({})); if (changed && !this.dead) this.ctx.refresh(); }
  learn(id) { void this.ctx.api('video_lookup', { id, auto: true, locale: this.ctx.locale }).then(({ matched }) => { if (matched) { this.ctx.refresh(); this.player?.renamed(); } return this.names(id); }).catch(() => {}); }
  async link(url) {
    const form = this.root.querySelector('.vh-paste'), button = form.querySelector('button'), error = this.root.querySelector('.vh-error');
    if (!url.trim() || button.disabled) return;
    error.textContent = ''; button.disabled = true; button.textContent = this.w.opening;
    try {
      const opened = await openLink(this.ctx, { url });
      if (opened && !this.dead) { form.querySelector('input').value = ''; this.learn(opened.id); void this.ctx.api('video_component').then(now => { this.component = now; }).catch(() => {}); this.play(opened.id, opened.episode); }
    } catch (failure) {
      if (failure?.message === 'VIDEO_LINK_M3U') { try { this.added(await this.list(url)); form.querySelector('input').value = ''; return; } catch (other) { failure = other; } }
      if (failure?.message !== 'VIDEO_CANCELLED') {
        error.textContent = videoError(failure, this.ctx.locale); form.querySelector('input').select();
        /* 认不出视频、要登录的网页还可以直接在网页里看 */
        if (['VIDEO_PAGE_UNKNOWN', 'VIDEO_PAGE_LOGIN', 'VIDEO_PAGE_COMPONENT_SYSTEM'].includes(failure?.message)) { const button = document.createElement('button'); button.type = 'button'; button.className = 'mg-btn'; button.dataset.page = url.trim(); button.textContent = this.w.inPage; error.append(' ', button); }
      }
    }
    finally { button.disabled = false; button.textContent = this.w.play; }
  }
  /* 加好了一个来源就进去翻；网页是打开来看 */
  added({ page, id, connection = id, protocol, name }) { if (page) { void this.web(page); return; } void this.load(); this.browse({ connection, protocol }, name); }
  list(address) { return this.ctx.api('video_servers', { operation: 'connect', protocol: 'video-list', address: address.trim() }); }
  async web(url) { const { openWeb } = await import('./video-web.js'); if (this.dead) return; this.page = await openWeb({ ...this.ctx, url, onClose: () => { this.page = null; } }); if (this.dead) this.page?.close(); }
  async path(path) {
    try {
      if (/\.m3u8?$/i.test(path)) { this.added(await this.list(path)); return; }
      const { api } = this.ctx, { id } = await api('video_open_local', { path }); this.learn(id);
      const { episodes } = await api('video_detail', { id });
      if (episodes.length > 1) { this.ctx.refresh(); this.ctx.openDetail(id); } else this.play(id);
    } catch (error) { this.oops(error); }
  }
  /* 服务器上的一部：几季的在详情页上切换；resume 是直接接着放 */
  async take(from, one, { play = false } = {}) {
    const { api } = this.ctx;
    try {
      const added = await api('video_add', { ...from, id: one.id, cover: one.cover, view: 'open', locale: this.ctx.locale });
      if (from.protocol === 'video-dav') this.learn(added.id);
      if (play) this.play(added.id, added.episode); else this.ctx.openDetail(added.id);
    } catch (error) { this.oops(error); }
  }

  /* ── 翻目录 ── */
  browse(from, name) { this.from = from; this.walk([{ id: '', name }]); }
  walk(trail, query = '') { this.trail = trail; this.query = query; pageNav.push({ video: { from: this.from, trail, query } }); this.draw(); }
  /* 前进后退走到这里：目录里的哪一层，或者回到上面 */
  go(state) { if (state) { this.from = state.from; this.trail = state.trail; this.query = state.query; this.draw(); } else if (this.from) this.leave(); }
  leave() { this.stop(); this.from = null; this.shop.hidden = true; this.shop.replaceChildren(); this.home.hidden = false; this.cover(); }
  /* 在库的影视分区里翻目录：别的几块先收起来 */
  cover() { this.root.closest('.lm-main')?.classList.toggle('is-browsing', !!this.from); }
  stop() { this.turn++; if (this.view) void this.ctx.api('video_cancel', { of: this.view }).catch(() => {}); this.view = ''; this.queue = []; this.pages = []; }
  draw(retry = false) {
    this.stop();
    const { esc } = this.ctx, { w } = this;
    this.view = `browse-${Date.now()}-${++this.serial}`; this.cursor = ''; this.ended = false; this.busy = false;
    this.home.hidden = true; this.shop.hidden = false; this.cover();
    const find = this.from.protocol === 'video-dav' ? w.searchHere : w.search;
    this.shop.innerHTML = `<header class="vh-head"><nav class="vh-trail"><button type="button" data-crumb="-1">${esc(w.kind)}</button><i aria-hidden="true">/</i>${this.trail.map((one, at) => at < this.trail.length - 1 ? `<button type="button" data-crumb="${at}">${esc(one.name)}</button><i aria-hidden="true">/</i>` : `<b>${esc(one.name)}</b>`).join('')}</nav>
      <form class="vh-find"><input type="search" value="${esc(this.query)}" placeholder="${esc(find)}" aria-label="${esc(find)}"></form><button type="button" class="mg-btn" data-off>${esc(w.disconnect)}</button></header>
      <div class="vh-pages"></div><p class="vh-state" role="status">${esc(w.loading)}</p>`;
    this.near.disconnect(); this.near.observe(this.shop.querySelector('.vh-state'));
    void this.more(retry);
  }
  async more(retry = false) {
    if (this.busy || this.ended || !this.from) return;
    const turn = this.turn, { w } = this, { esc, locale } = this.ctx, state = this.shop.querySelector('.vh-state');
    this.busy = true;
    try {
      const result = await this.ctx.api('video_browse', { ...this.from, parent: this.query && this.from.protocol !== 'video-dav' ? '' : this.trail.at(-1).id, query: this.query, start: this.cursor, cursor: this.cursor, view: this.view, ...(retry ? { retry } : {}) });
      if (turn !== this.turn) return;
      /* 对方一直说「还有下一页」却给不出新东西，或者翻得没完没了：到此为止 */
      this.ended = !result.next || result.next === this.cursor || !result.items.length || this.pages.length + 1 >= LONGEST;
      this.cursor = result.next;
      if (result.items.length) {
        const section = document.createElement('div'); section.className = 'vh-posters'; section.dataset.page = this.pages.length;
        this.pages.push(result.items); this.shop.querySelector('.vh-pages').append(section); this.fill(section); this.near.observe(section);
      }
      state.textContent = !this.pages.length ? w.noResults : this.ended && result.next && result.items.length ? w.tooMany : '';
    } catch (error) {
      if (turn !== this.turn || error?.message === 'VIDEO_CANCELLED') return;
      this.ended = true;
      const login = error?.message === 'VIDEO_SERVER_AUTH' && ['jellyfin', 'emby', 'video-dav'].includes(this.from.protocol);
      state.innerHTML = `${esc(videoError(error, locale))} <button type="button" class="mg-btn" ${login ? 'data-login' : 'data-retry'}>${esc(login ? w.reconnect : w.retry)}</button>`;
    } finally {
      if (turn === this.turn) { this.busy = false; /* 一页不够高时接着要，直到屏幕填满 */ if (!this.ended && state.getBoundingClientRect().top < innerHeight + 600) void this.more(); }
    }
  }
  fill(section) {
    const { esc } = this.ctx;
    section.style.minHeight = '';
    const { w } = this, name = one => one.season > 1 ? one.title + ' ' + w.seasonNumber(one.season) : one.title, under = one => [one.subtitle, one.count > 1 ? w.episodeCount(one.count) : '', one.year].filter(Boolean).join(' · ');
    section.innerHTML = this.pages[section.dataset.page].map((one, at) => `<button type="button" class="vh-card" data-at="${at}"${one.image || one.cover ? ` data-poster="${esc(one.id)}"${one.cover ? ` data-cover="${esc(one.cover)}"` : ''}` : ''}><span class="vh-cover">${one.kind === 'folder' && !one.image ? FOLDER : `<span>${esc(name(one))}</span>`}</span><b>${esc(name(one))}</b>${under(one) ? `<small>${esc(under(one))}</small>` : ''}</button>`).join('');
    for (const card of section.querySelectorAll('[data-poster]')) this.near.observe(card);
  }
  /* 看得见的才有内容：整页滚远了只留高度，海报滚远了把图卸掉 */
  watchPosters() {
    this.queue = []; this.loading = 0; this.pages = [];
    this.near = new IntersectionObserver(entries => {
      for (const { isIntersecting, target } of entries) {
        if (target.matches('.vh-state')) { if (isIntersecting) void this.more(); continue; }
        if (target.matches('.vh-posters')) {
          if (isIntersecting && !target.firstChild) this.fill(target);
          else if (!isIntersecting && target.firstChild && target.offsetHeight) { target.style.minHeight = target.offsetHeight + 'px'; target.replaceChildren(); }
          continue;
        }
        const box = target.querySelector('.vh-cover'), img = box?.querySelector('img');
        if (isIntersecting && !img) { this.queue.push(target); this.pump(); }
        if (!isIntersecting) { this.queue = this.queue.filter(one => one !== target); if (img) { const text = document.createElement('span'); text.textContent = target.querySelector('b').textContent; img.src = ''; img.replaceWith(text); } }
      }
    }, { rootMargin: '1200px 0px' });
  }
  pump() {
    while (this.loading < 4 && this.queue.length) {
      const card = this.queue.shift();
      if (!card.isConnected) continue;
      const { api } = this.ctx, ask = { ...(card.dataset.connection ? { connection: card.dataset.connection } : this.from), id: card.dataset.poster, cover: card.dataset.cover || '' };
      this.loading++;
      void api('video_picture', { ...ask, view: this.view }).then(async ({ data, kept }) => {
        const small = data && !kept ? await shrink(data, POSTER) : data;
        if (small && !kept) void api('video_poster', { ...ask, data: small }).catch(() => {});
        if (small && card.isConnected) card.querySelector('.vh-cover').innerHTML = `<img src="${small}" alt="" draggable="false">`;
      }).catch(() => {}).finally(() => { this.loading--; this.pump(); });
    }
  }

  listen() {
    const { root, life: { signal } } = this;
    /* 接着看里没有画面、拿封面顶上的：竖的整张居中放 */
    root.addEventListener('load', event => { if (event.target.matches?.('.vh-still img')) event.target.classList.toggle('is-tall', event.target.naturalHeight > event.target.naturalWidth); }, { signal, capture: true });
    root.addEventListener('submit', event => {
      event.preventDefault();
      const input = event.target.querySelector('input');
      if (event.target.matches('.vh-paste')) void this.link(input.value);
      if (event.target.matches('.vh-find')) this.walk(this.trail, input.value.trim());
    }, { signal });
    /* 粘贴一整条链接就直接播，不用再点按钮 */
    root.addEventListener('paste', event => { const text = event.clipboardData?.getData('text').trim() || ''; if (event.target.closest('.vh-paste') && VIDEO_LINK.test(text)) { event.preventDefault(); event.target.value = text; void this.link(text); } }, { signal });
    root.addEventListener('click', event => {
      const button = event.target.closest('button'); if (!button || !root.contains(button)) return;
      const { dataset } = button; if ('openBook' in dataset || button.type === 'submit') return;
      event.stopPropagation(); void this.press(button, dataset);
    }, { signal });
  }
  async press(button, data) {
    const { api, invoke, esc, locale } = this.ctx, { w } = this;
    if (data.way === 'file') { const file = await invoke('pick_patch_file', { title: w.file, directory: '' }).catch(() => null); if (file) await this.path(file); }
    if (data.way === 'folder') { const picked = await invoke('pick_directories', { multiple: false, initial: null }).catch(() => null); if (picked?.[0]) await this.path(picked[0]); }
    if (data.way === 'server') connectServer(this.ctx, { onDone: added => this.added(added) });
    if (data.server) this.browse({ connection: data.server, protocol: this.servers.find(one => one.id === data.server)?.protocol }, button.querySelector('span').textContent);
    if (data.page && button.matches('.vh-error button')) { this.root.querySelector('.vh-error').textContent = ''; await this.web(data.page); return; }
    if (data.play) this.play(data.play);
    if (data.resume) { const one = this.resume[data.resume]; await this.take({ connection: one.connection }, one, { play: true }); }
    if (data.form) { this.form = data.form; this.paint(); }
    if (data.crumb === '-1') { pageNav.push(null); this.leave(); } else if (data.crumb) this.walk(this.trail.slice(0, Number(data.crumb) + 1));
    if ('retry' in data) this.draw(true);
    if ('login' in data) connectServer(this.ctx, { replace: this.from.connection, protocol: this.from.protocol, onDone: () => this.draw(true) });
    if ('at' in data) {
      const one = this.pages[button.closest('[data-page]').dataset.page][data.at];
      if (one.kind === 'folder') this.walk([...this.trail, { id: one.id, name: one.title }]);
      else { button.disabled = true; await this.take(this.from, one); button.disabled = false; }
    }
    try {
      if ('off' in data) { await api('video_servers', { operation: 'remove', id: this.from.connection }); this.resume = []; this.leave(); await this.load(); }
      if (data.drop) { await api('video_remove', { id: data.drop }); this.ctx.refresh(); }
      if (data.join) { await api('video_join', { id: data.join, into: data.into }); this.ctx.refresh(); }
      if (data.apart) { await api('video_apart', { id: data.apart }); this.ctx.refresh(); }
      if (data.component === 'remove') { this.component = await api('video_component', { operation: 'remove' }); this.paint(); }
      if (data.component === 'install' && await installComponent({ api, locale, esc })) { this.component = await api('video_component'); this.ctx.toast(this.component.job?.current ? w.latest : w.updated); this.paint(); }
    } catch (error) { this.oops(error); }
  }
  close() { if (this.dead) return; this.dead = true; this.stop(); this.near.disconnect(); this.life.abort(); void this.ctx.api('video_cancel', { of: 'resume' }).catch(() => {}); void this.player?.close(); this.page?.close(); this.root.remove(); }
}

let watch = null;
/* 换了语言就重做一块；其余时候一直是同一块 */
export function place(slot, items, ctx) {
  if (!watch || watch.dead || watch.ctx.locale !== ctx.locale) { watch?.close(); watch = new Watch({ ...ctx }); }
  const mine = watch, typing = mine.root.contains(document.activeElement) ? document.activeElement : null;
  slot.replaceChildren(mine.root); mine.update(items, ctx); mine.cover(); typing?.focus({ preventScroll: true });
  /* 重画会马上再放回来；过了这一拍还没人放就是离开了。正在播的时候留到播完 */
  return () => { const gone = () => { if (mine.dead || mine.root.isConnected) return; if (mine.player || mine.page) setTimeout(gone, 1000); else mine.close(); }; setTimeout(gone, 0); };
}
/* 库里那张「接着看」的大卡 */
export const watchPlay = id => watch?.play(id);
/* 库的前进后退先问这里；目录里走了一层就返回 true */
export function watchState(state) { if (!watch || watch.dead || !watch.root.isConnected) return false; if (state?.video) { watch.go(state.video); return true; } watch.go(null); return false; }

/* 「原创」主题：单独一页 */
export function mountVideoPage(main, ctx) {
  let stop = null, over = false;
  const slot = document.createElement('div'); slot.className = 'vh-slot vh-alone'; main.replaceChildren(slot);
  const draw = async () => {
    const shelf = await ctx.api('video_shelf').catch(() => ({ works: [] }));
    if (over || !ctx.isCurrent()) return;
    stop = place(slot, shelf.works.map(videoItem), { ...ctx, refresh: () => void draw(), hint: () => shelf.suggestion });
  };
  slot.addEventListener('click', event => { const id = event.target.closest('[data-open-book]')?.dataset.openBook; if (id) ctx.openDetail(id.slice(VIDEO_PREFIX.length)); });
  void draw().then(() => { const state = pageNav.take?.()?.state; if (state?.video) watchState(state); });
  const unlisten = pageNav.listen(state => { watchState(state); return true; });
  const undrop = onDrop(ctx.invoke, paths => { if (ctx.isCurrent()) watchDrop(paths); });
  return () => { over = true; slot.remove(); stop?.(); undrop(); unlisten?.(); };
}
/* 拖进来的文件：正在看影视这一页时视频和文件夹都收，返回收下没有 */
export function watchDrop(paths) {
  if (!watch || watch.dead || !watch.root.isConnected || watch.player) return false;
  const path = paths.find(one => VIDEO_FILE.test(one)) || paths.find(one => !/\.[a-z0-9]{1,5}$/i.test(one));
  if (path) void watch.path(path);
  return !!path;
}
/* 添加菜单里的「视频链接」：光标放进贴链接的框 */
export function watchPaste(url = '') { if (!watch || watch.dead) return; if (watch.from) watch.leave(); if (url) void watch.link(url); else watch.root.querySelector('.vh-paste input').focus(); }
export const watchOpen = path => watch?.path(path);
/* 从「添加资源」的列表点进来：直接翻这个服务器 */
export const watchFrom = (connection, name, protocol) => watch?.browse({ connection, protocol }, name);
