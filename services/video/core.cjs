// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 视频服务的本体：video_* 动作。平时跑在自己的线程里（index.cjs 起），坏来源拖不住界面、查词和正在玩的游戏。
   几种来源（贴的链接和网页、本地文件、用户加的各种来源 places.cjs）都换成同一套：
   作品 { work, episodes } 进 store.cjs，播放 { streams, subtitles } 交给 session.cjs 认轨道、gateway.cjs 送给页面，字幕都过 subtitles.cjs。 */
const store = require('./store.cjs');
const local = require('./local.cjs');
const places = require('./places.cjs');
const subtitles = require('./subtitles.cjs');
const link = require('./link.cjs');
const page = require('./page.cjs');
const component = require('./component.cjs');
const pictures = require('./pictures.cjs');
const anime = require('./anime.cjs');
const recommend = require('./recommend.cjs');
const names = require('./names.cjs');
const titles = require('./titles.cjs');
const { Gateway } = require('./gateway.cjs');
const { Session } = require('./session.cjs');
const { tongue } = require('./languages.cjs');
const { Guard, signal, plain } = require('./guard.cjs');

const gateways = new Map();
const gatewayOf = root => { if (!gateways.has(root)) gateways.set(root, new Gateway()); return gateways.get(root); };
/* 同时只放一集：开下一集之前先把上一集整个关掉，只有一个 ffmpeg */
const playing = new Map(), guard = new Guard();
let turn = 0;
function close(id) { const one = playing.get(id); if (one) { playing.delete(id); one.close(); } }
const session = id => { const one = playing.get(String(id)); if (!one) throw Error('VIDEO_SESSION_CLOSED'); return one; };

const sourceOf = request => 'server:' + request.connection;
const guarded = (request, work, options = {}) => guard.run(sourceOf(request), { view: String(request.view || ''), retry: request.retry === true, ...options }, work);
const posterKey = request => [sourceOf(request), request.id || '', request.cover || ''].join('|');
async function picture(request, ctx) {
  try { return request.id || request.cover ? await places.of(ctx.root, request.connection).image(ctx.root, request, ctx.crypt) : null; } catch (error) { if (error.message === 'VIDEO_CANCELLED') throw error; return null; }
}
/* 封面拿不到不影响加进库 */
async function saveCover(ctx, id, read) {
  try { const bytes = await read(), name = bytes && pictures.writeCover(ctx.root, id, bytes); if (name) store.saveCover(ctx.db, id, name, { replace: true }); } catch { /* 播放以后用画面里的一帧 */ }
}

async function sources(ref, ctx, can, fresh) {
  if (ref.path) return local.play(ref);
  if (ref.connection) return places.of(ctx.root, ref.connection).play(ctx.root, ref, ctx.crypt, can);
  const href = link.address(ctx.root, ref.link, ctx.crypt, ref.at);
  if (ref.page) {
    const one = await page.resolve(ctx.root, href, { signal: signal(80000), fresh });
    if (one.entries) throw Error('VIDEO_PAGE_UNKNOWN');
    return page.play(one, href);
  }
  return { streams: [{ label: '', kind: 'file', type: '', client: link.client(href), href }], subtitles: [] };
}

/* 先真的连一次再收进库：过期的、不是视频的当场说清楚；是网页就请 yt-dlp 认 */
async function look(href, root) {
  const own = signal(20000), late = () => Error(own.aborted ? 'VIDEO_SOURCE_SLOW' : 'VIDEO_LINK_OFFLINE');
  const client = link.client(href), answer = await client.stream(href, { headers: { Accept: '*/*', Range: 'bytes=0-65535' }, signal: own }).catch(error => { throw /^VIDEO_/.test(error?.message) ? error : late(); });
  const status = answer.status, good = status === 200 || status === 206, title = link.named(answer.headers.get('content-disposition'), href);
  let head = Buffer.alloc(0);
  /* 链接里没有文件名时多读一点：MKV 开头常写着片名 */
  try { if (good) for await (const chunk of answer.body) { head = Buffer.concat([head, chunk]); if (head.length >= (title ? 1024 : 65536)) break; } } catch { throw late(); } finally { answer.body.destroy(); }
  const kind = good ? require('./media/inspect.cjs').sniff(head) : '';
  /* 有的网站不认识的程序一律拒绝：看着是网页地址就还是交给组件认 */
  const site = kind === 'page' || !kind && /^text\/html/i.test(answer.headers.get('content-type') || '') && !/\.(mkv|mp4|m4v|webm|ts|avi|m3u8)$/i.test(new URL(href).pathname);
  if (site) return { page: await page.resolve(root, href, { signal: signal(80000), fresh: true }) };
  if (!good) throw Error(link.refused(status));
  if (!kind) throw Error('VIDEO_LINK_UNKNOWN');
  /* 写着许多视频的列表和一集的分段清单开头一样 */
  if (kind === 'hls' && /#EXTINF/.test(head) && !/#EXT-X-/.test(head)) throw Error('VIDEO_LINK_M3U');
  return { title: title || kind === 'mkv' && (await require('./media/matroska.cjs').probe(async (at, size) => head.subarray(at, at + size)).catch(() => null))?.title || '' };
}
async function openLink(request, ctx) {
  const { db, root, crypt } = ctx, href = link.clean(request.url), { page: site, title } = await look(href, root);
  still();
  const known = names.parse(site ? site.title : title || '');
  if (request.id) {
    if (site?.entries) throw Error('VIDEO_LINK_LIST');
    const work = store.row(db, request.id), episode = request.episode || store.detail(db, work.id).episodes[0].id, key = link.keep(root, href, crypt);
    const old = store.relink(db, work.id, episode, { link: key, ...(site ? { page: true } : {}) });
    if (old !== key && !store.usesLink(db, old)) link.forget(root, old, crypt);
    return { id: work.id, episode };
  }
  const list = site?.entries && link.together(site.entries.map(one => one.href)), key = link.keep(root, list ? list.join(' ') : href, crypt);
  /* 再贴一次同一条：还是原来那部的那一集，改过的名字不动 */
  const same = store.linked(db, key);
  if (same) return same;
  /* 认得出片名就用片名，库里已经有这部就跟它叫一样的；文件名是一串编号、什么都没写的，才用页面给的「未命名」 */
  const guess = site ? site.series || (Number.isFinite(known.episode) ? known.title : '') : known.title, name = site?.title || guess || String(request.title || '').slice(0, 200) || title;
  const episodes = list ? list.map((_, at) => ({ key: key + '#' + at, title: site.entries[at].title, number: names.parse(site.entries[at].title).episode, ref: { link: key, page: true, at } }))
    : [{ key, title: name, number: site?.episode ?? known.episode, ref: { link: key, ...(site ? { page: true } : {}) } }];
  const id = store.save(db, { key, title: list ? name : store.called(db, guess) || guess || name, guess, source: 'link', ref: { link: key }, summary: site?.summary || '' }, episodes);
  if (site?.cover) await saveCover(ctx, id, () => link.client(site.cover, { base: href }).request(site.cover, { max: 4 * 1024 * 1024 }).then(answer => answer.bytes));
  return { id, episode: store.detail(db, id).episodes[0].id };
}

/* 查到过的条目：页面只交回编号，内容用这边自己记着的 */
const subjects = new Map();
/* 已经查过是哪部了：对上了，或者查过没对上。只有标题的不算 */
const looked = work => { const info = work.info ? JSON.parse(work.info) : {}; return !!(info.bangumi || info.asked); };
async function lookup(request, { db, root, fetcher }) {
  /* 认出的片名里可能还带着「第2期」：季数另外加，片名里先去掉 */
  const work = store.row(db, request.id), typed = String(request.query || '').trim().slice(0, 100), { season } = names.parse(work.title), title = typed || names.bare(work.guess, season);
  if (!title || request.auto && (looked(work) || ['service', 'list'].includes(work.source))) return { options: [] };
  const { match, options } = await guard.run('info', { view: String(request.view || ''), quiet: true }, () => anime.search(root, title, { season: typed ? null : season, fetcher, signal: signal(20000) }));
  for (const one of [match, ...options].filter(Boolean)) subjects.set(one.id, one);
  while (subjects.size > 200) subjects.delete(subjects.keys().next().value);
  if (request.auto) { if (match) await apply(work, match, { db, root, fetcher }, request); else store.saveInfo(db, work.id, { asked: true }); return { matched: !!match, options: match ? [] : options.length }; }
  return { options: options.map(({ large, ...one }) => one) };
}
/* chosen：用户自己点的条目，同步收藏时以它为准 */
async function apply(work, one, { db, root, fetcher }, { locale = 'zh', chosen = false } = {}) {
  const { id } = work, info = { bangumi: one.id, ...(one.language ? { language: one.language } : {}), ...(one.film ? { film: true } : {}), ...(chosen ? { manual: true } : {}), summary: one.summary };
  /* 服务器上的作品标题、封面用它自己的，只借来简介；各集的标题另外取（titlesFor） */
  if (work.source === 'server' && !chosen) { store.saveInfo(db, id, info); return; }
  /* Bangumi 没有英文名：英文界面里文件名写的就是英文片名时留着它 */
  const title = locale === 'ja' ? one.name : locale === 'en' ? /^[\x20-\x7e]+$/.test(work.guess) ? work.guess : one.name : one.nameCn || one.name;
  store.saveInfo(db, id, info, { form: one.form, title, original: one.name, summary: one.summary, year: one.year });
  await saveCover({ db, root }, id, () => guard.run('info', { quiet: true }, () => anime.cover(root, one, { fetcher, signal: signal(20000) })));
}

/* 补各集的标题：页面打开以后在后面慢慢取，取不到照常能看。给了作品就只补它，没给就把最近动过的补几部 */
let filling = null, trying = null;
const FILL = 80000, ROUND = 4;
async function titlesFor(request, ctx) {
  const { db, root, fetcher = fetch } = ctx;
  while (filling) await filling.catch(() => {});
  still();
  const todo = [];
  for (const id of request.id ? [request.id] : store.recent(db)) { const work = store.row(db, id), episodes = store.parts(db, id); if (titles.due(work, episodes)) todo.push([work, episodes]); if (todo.length >= ROUND) break; }
  let changed = false;
  const run = async () => {
    for (const [work, episodes] of todo) {
      trying = work;
      try {
        const facts = work.source === 'server' ? await places.of(root, work.ref.connection).facts(root, work.ref, ctx.crypt) : null;
        const { titles: found, entry } = await titles.collect({ root, fetcher }, work, episodes, facts); still();
        /* 标题已经认准是哪个条目：封面、简介用同一个结论。取的这一会儿用户自己选了的不动 */
        const fresh = store.row(db, work.id);
        if (entry && !JSON.parse(fresh.info || '{}').bangumi) { await apply(fresh, entry, ctx, { locale: request.locale }); still(); found.bangumi = entry.id; changed = true; }
        changed = store.saveTitles(db, work.id, found) || changed;
      } catch (error) { if (signal().aborted) throw error; try { store.saveTitles(db, work.id, titles.missed(work)); } catch { /* 作品刚被移走 */ } }
    }
  };
  filling = run();
  try { await filling; } finally { filling = null; }
  return { changed };
}

/* 用户的母语：设置里译文和释义用的那种 */
const nativeOf = root => { try { return new (require('../settings.cjs').Settings)(root).read('translation').learnerLanguage || 'zh'; } catch { return 'zh'; } };
/* 这件事已经超时或被取消：请求返回了，数据库也关了，后面的不能再做 */
const still = () => { if (signal().aborted) throw Error('VIDEO_CANCELLED'); };
/* 整集字幕取完时请求早就返回了，自己开一次连接来存；这一集已经被移走的不存 */
function keepLater(root, work, episode, ...rest) {
  const db = store.open(root);
  try { store.episode(db, work, episode); store.saveSubtitle(db, work, episode, ...rest); } finally { db.close(); }
}
/* 用户选好了哪几行：这部作品记住，别的作品沿用；自己载入的文件，不勾了就不再自动用它，但还留在单子里 */
function chosen(db, one, specs) {
  store.saveLines(db, one.work, specs);
  if (one.study) store.saveStudy(db, one.work, one.study);
  for (const file of one.own) { const on = one.rows.some(row => row.track === file); if (on === file.off) { const role = (on ? '' : 'off:') + file.id; store.moveSubtitle(db, one.work, one.episode, file.role, role); Object.assign(file, { role, off: !on }); } }
}
async function play(request, ctx) {
  const { db, root } = ctx, mine = ++turn;
  guard.cancel('play');
  for (const id of [...playing.keys()]) close(id);
  const work = store.row(db, request.id), episode = store.episode(db, work.id, request.episode), can = { hevc: request.can?.hevc === true, av1: request.can?.av1 === true };
  const kept = store.progress(db, work.id, episode.episode_id), saved = store.subtitles(db, work.id, episode.episode_id), usual = store.lastStudy(db), { lines: specs, ...layout } = store.layoutOf(db, work.id);
  return guard.run('play', { view: 'play', quiet: true, limit: 100000 }, async () => {
    const media = await sources(episode.ref, ctx, can, request.again === true).catch(error => { throw plain(error); }), gateway = await gatewayOf(root).start();
    const one = new Session({ root, gateway, streams: media.streams, external: media.subtitles, saved, specs, native: nativeOf(root), wanted: work.study, usual, can, report: media.report, release: media.release, position: kept || media.position || 0, keep: (role, name, lines) => { try { keepLater(root, work.id, episode.episode_id, role, name, '', lines); } catch { /* 存不下就下次再取 */ } } });
    let source;
    try { await one.start(); source = await one.source(); if (mine !== turn) throw Error('VIDEO_CANCELLED'); still(); } catch (error) { one.close(); throw plain(error); }
    const id = require('node:crypto').randomUUID();
    Object.assign(one, { work: work.id, episode: episode.episode_id });
    playing.set(id, one);
    const { position } = one;
    void media.report?.('start', position);
    return { session: id, source, qualities: media.streams.map(stream => stream.label), title: work.title, episodeTitle: episode.title, position, offsetMs: work.offset_ms, layout, needsCover: !work.cover, renewable: !!episode.ref.page, ...one.cues(-1) };
  });
}

/* ctx: { db, root }，测试另给 crypt（假的加密）和 fetcher（假的 Bangumi） */
async function dispatch(request, ctx) {
  const { db, root } = ctx;
  store.ensure(db);
  switch (request.action) {
    case 'video_open_local': {
      const described = local.describe(request.path);
      /* 文件挪了地方：原来那部接着用，进度和字幕都在 */
      if (request.id) return store.relocate(db, request.id, described);
      return { id: store.save(db, described.work, described.episodes) };
    }
    case 'video_servers': {
      if (request.operation === 'connect') return guard.run('connect', { view: String(request.view || ''), quiet: true }, () => places.kind(request.protocol).connect(root, request, ctx.crypt));
      if (request.operation === 'remove') return places.remove(root, String(request.id));
      if (request.operation === 'forget') return places.forget(String(request.id));
      return { servers: places.list(root) };
    }
    case 'video_browse': return guarded(request, () => places.of(root, request.connection).browse(root, request, ctx.crypt));
    /* 服务器自己的「接着看」：只列出来，不写进库；已经从库里看过的不重复列 */
    case 'video_resume': {
      const lists = await Promise.all(places.list(root).filter(one => places.kind(one.protocol).resume).map(one => guard.run('server:' + one.id, { view: String(request.view || ''), quiet: true, limit: 12000 }, () => places.kind(one.protocol).resume(root, one.id, ctx.crypt)).then(items => items.map(item => ({ ...item, connection: one.id, server: one.name })), () => [])));
      return { items: lists.flat().filter(one => !store.watched(db, one.id)) };
    }
    /* 海报先看缓存；新取的由页面缩小后用 video_poster 交回来存 */
    case 'video_picture': {
      const kept = pictures.readPoster(root, posterKey(request));
      if (kept) return { data: kept, kept: true };
      const bytes = await guarded(request, () => picture(request, ctx), { quiet: true });
      return { data: bytes ? pictures.dataUrl(bytes) : '' };
    }
    case 'video_poster': pictures.writePoster(root, posterKey(request), pictures.fromPage(request.data)); return { saved: true };
    case 'video_cancel': guard.cancel(String(request.of || '')); return { cancelled: true };
    case 'video_add': {
      const result = await guarded(request, () => places.of(root, request.connection).work(root, request, ctx.crypt));
      /* 只是点开看看的不进库的列表；加入库或真的看过才算 */
      const id = store.save(db, result.work, result.episodes, { listed: request.keep === true });
      if (!store.row(db, id).cover) await saveCover(ctx, id, () => guarded(request, () => picture({ ...request, id: result.image, cover: result.cover }, ctx), { quiet: true }));
      return { id, episode: result.episode ? store.episodeId(result.episode) : '' };
    }
    case 'video_keep': return store.list(db, request.id);
    case 'video_detail': { const detail = store.detail(db, request.id); if (request.brief) return detail; return { ...detail, work: { ...detail.work, cover: pictures.readCover(root, detail.work.cover) }, ...require('../game-detail.cjs').collected(db, request.id, true) }; }
    case 'video_open_link': guard.cancel('link'); return guard.run('link', { view: 'link', quiet: true, limit: 100000 }, () => openLink(request, ctx));
    case 'video_component': return request.operation === 'install' ? component.install(root, ctx.fetcher ? { fetcher: ctx.fetcher } : {}) : request.operation === 'remove' ? component.remove(root) : component.status(root);
    case 'video_join': return store.join(db, request.id, request.into, Number.isFinite(request.number) ? request.number : null);
    case 'video_apart': return store.keepApart(db, request.id);
    case 'video_lookup': return lookup(request, ctx);
    case 'video_match': { const one = subjects.get(Number(request.subject)); if (!one) throw Error('VIDEO_INFO_OFFLINE'); await apply(store.row(db, request.id), one, ctx, { locale: request.locale, chosen: true }); return { id: request.id }; }
    case 'video_titles': return guard.run('titles', { view: String(request.view || ''), quiet: true, limit: FILL }, () => titlesFor(request, ctx)).catch(error => { if (error.message !== 'VIDEO_SOURCE_SLOW') throw error; if (trying) store.saveTitles(db, trying.id, titles.missed(trying)); return { changed: false }; });
    case 'video_form': return store.saveForm(db, request.id, String(request.form));
    case 'video_rename': return store.rename(db, request.id, request.title);
    case 'video_play': return play(request, ctx);
    /* 换音轨、换清晰度：同一集重新给一个地址，页面从原来的位置接着放 */
    case 'video_switch': return await session(request.session).source({ stream: Number(request.stream) || 0, audio: request.audio }).catch(error => { throw plain(error); });
    case 'video_cues': return session(request.session).cues(Number(request.version));
    case 'video_stop': { const one = playing.get(String(request.session)); void one?.report?.('stop', Math.max(0, Number(request.seconds) || 0)); close(String(request.session)); return { stopped: true }; }
    case 'video_problem': return { problem: gatewayOf(root).problem(String(request.ticket)) };
    case 'video_subtitle': {
      const one = session(request.session); let name, bytes;
      if (request.path) ({ name, bytes } = local.readSubtitle(request.path));
      else { const href = link.clean(request.url), client = link.client(href), answer = await client.request(href, { max: subtitles.MAX_BYTES }); bytes = answer.bytes; name = link.named(answer.headers.get('content-disposition'), href) || ''; }
      const { files, specs } = await one.load(name, subtitles.open(bytes, { language: tongue({ label: name.replace(/\.[a-z0-9]+$/i, '') }) }));
      for (const file of files) store.saveSubtitle(db, one.work, one.episode, file.role, name, file.language, file.cues, file.signs);
      chosen(db, one, specs);
      return { loaded: name, ...one.cues(-1) };
    }
    /* 显示哪几行、从上到下怎么排、每行什么样；page 是播放器自己从 m3u8 里读到的字幕是什么语言 */
    case 'video_lines': {
      const one = session(request.session);
      if (request.page) one.heard(String(request.page)); else chosen(db, one, await one.set(request.lines));
      return one.cues(-1);
    }
    case 'video_progress': {
      const one = playing.get(String(request.session));
      void one?.report?.('progress', Number(request.seconds) || 0, request.paused === true);
      return store.saveProgress(db, request.id, request.episode, Number(request.seconds), Number(request.duration));
    }
    case 'video_layout': return store.saveLayout(db, request.id, request.layout);
    case 'video_offset': return store.saveOffset(db, request.id, request.offsetMs);
    case 'video_recommend': return recommend.dispatch(request, { db, root, guard });
    case 'video_still': {
      const work = store.row(db, request.id), episode = store.episode(db, work.id, request.episode).episode_id;
      if (!request.data) return { data: pictures.readCover(root, store.still(db, work.id, episode)) };
      store.saveStill(db, work.id, episode, pictures.writeCover(root, work.id + '-' + episode, pictures.fromPage(request.data, 200000)), { line: request.line, meaning: request.meaning });
      return { saved: true };
    }
    case 'video_cover': {
      const work = store.row(db, request.id), bytes = pictures.fromPage(request.data);
      if (work.cover) return { saved: false };
      const name = pictures.writeCover(root, work.id, bytes);
      if (name) store.saveCover(db, work.id, name);
      return { saved: !!name };
    }
    case 'video_clip': return (await gatewayOf(root).start()).clip(String(request.id));
    case 'video_remove': { const keys = store.links(db, request.id), done = store.remove(db, request.id); for (const key of keys) if (!store.usesLink(db, key)) link.forget(root, key, ctx.crypt); return done; }
    default: throw Error('UNKNOWN_ACTION');
  }
}

/* 做卡时取这一句的原声和截图（services/library-reader.cjs） */
const captured = (root, clip) => gatewayOf(root).captured(clip);
function stop(root) {
  guard.stop();
  for (const [id, one] of [...playing]) if (one.root === root) close(id);
  const gateway = gateways.get(root); if (gateway) { gateway.stop(); gateways.delete(root); }
}

module.exports = { dispatch, captured, stop };
