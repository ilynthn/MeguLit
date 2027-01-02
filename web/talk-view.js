// SPDX-License-Identifier: GPL-3.0-or-later
/* 交流的新界面（2027-01-02，维护者看过图后定稿）：首页、一条帖子、作品的讨论区。forum-view.js 先问服务器认不认识这一版
   （forum_talk），认识才把页面交过来；旧服务器还是原来的列表，这里的东西一样都不出现。
   同一份代码装在两处：社区 › 交流，和游戏、小说、漫画、影视详情页的「讨论」。
   进度、词典、收单词都在本机（services/talk-works.cjs）；发到服务器的只有用户自己点的那一下。
   折起来：标了剧透，或聊到的地方超过你读到的（同一种单位才比），自己的帖子不折。 */
import {talkWords, fill, place, ago, icon} from './talk-words.js';
import {forumWords, errorText as forumError, TAGS} from './forum-view.js';
import {galleryHTML, bindGallery} from './forum-pictures.js';
import {paragraphHTML, fitRuby} from './daily-view.js';
import {bindTextLookup} from './lookup-host.js';
import {openLoginDialog} from './account-ui.js';
import {openCompose} from './talk-compose.js';
import {busyText} from './rate-limit.js';

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
export const COVER = cover => /^data:image\/|^blob:/.test(cover || '');

/* 服务器的错误码 → 一句话。adult：开了成人显示的人，被当成露骨内容时先提醒他标成成人话题 */
export function talkError(error, locale, { adult = false } = {}) {
  const w = talkWords(locale), code = String(error?.message || error || '').replace(/^FORUM_/, '');
  if (adult && code === 'MODERATION_ADULT') return w.MARK_ADULT;
  return Object.hasOwn(w, code) && /^[A-Z_]+$/.test(code) ? w[code] : forumError(error, locale);
}

/* 这一帖现在要不要先收着：'' 不收，'spoiler' 标了剧透，'ahead' 聊到的地方比你读到的远 */
export function held(post, mine) {
  if (post.author?.mine) return '';
  const at = post.progress;
  if (at && mine) {
    if (mine.unit === 'done') return '';
    if (at.unit === 'done') return 'ahead';
    if (at.unit === mine.unit) return at.value > mine.value ? 'ahead' : '';
  }
  return post.spoiler ? 'spoiler' : '';
}
export function heldLine(post, mine, w) {
  const why = held(post, mine);
  if (why === 'ahead') return fill(w.foldMine, { at: place(post.progress, w), mine: place(mine, w) });
  return post.progress ? fill(w.fold, { at: place(post.progress, w) }) : w.foldSpoiler;
}
/* 回复按楼排：回复某一楼的跟在那一楼下面，再回复它的也排在同一楼里 */
export function floors(replies) {
  const byId = new Map(replies.map(reply => [reply.id, reply])), roots = [], under = new Map();
  for (const reply of replies) {
    let top = reply;
    for (let step = 0; top.replyTo && byId.has(top.replyTo.id) && step < 300; step++) top = byId.get(top.replyTo.id);
    if (top === reply) roots.push(reply);
    else under.set(top.id, [...under.get(top.id) || [], reply]);
  }
  return roots.map(root => ({ root, inside: under.get(root.id) || [] }));
}
const paragraphs = (text, esc) => String(text || '').split(/\n{2,}/).map(part => `<p>${esc(part).replace(/\n/g, '<br>')}</p>`).join('');

/* 这次打开程序期间记着：排序和筛选、点开过的折叠帖 */
const memory = { sort: 'new', tag: '', lens: '', whole: false, opened: new Set() };

export function createTalk(host, o) {
  const { api, locale, esc, toast, isCurrent = () => true } = o, w = talkWords(locale), f = forumWords(locale);
  const stop = new AbortController(), { signal } = stop;
  let screen = { name: 'home' }, turn = 0, signedIn = false, adult = false, images = {}, posts = new Map(), works = {}, mine = null, query = '', page = 0, menu = null, lookups = null;
  const alive = at => at === turn && isCurrent() && host.isConnected && !signal.aborted;

  /* ---- 小块 ---- */
  const who = (person, size = '') => {
    const image = o.avatarHTML(person, images, esc);
    return `<span class="tlk-av ${size}">${o.person ? o.person(person, image).replace('<button ', '<button tabindex="-1" aria-hidden="true" ') : image}</span>`;
  };
  const name = person => o.person ? o.person(person, `<b>${esc(person.name)}</b>`) : `<b>${esc(person.name)}</b>`;
  const cover = (work, size = '') => `<span class="tlk-cover ${size}">${COVER(work?.cover) ? `<img src="${esc(work.cover)}" alt="" loading="lazy">` : `<span class="tlk-plate" lang="ja">${esc([...String(work?.title || '')].slice(0, 12).join(''))}</span>`}</span>`;
  const button = (act, label, extra = '') => `<button type="button" data-tlk="${act}" ${extra}>${label}</button>`;
  const segment = (act, items, on) => `<div class="lb-seg mg-subnav-track is-minor tlk-seg" role="group">${items.map(([id, label]) => `<button type="button" data-tlk="${act}" data-id="${id}" aria-pressed="${id === on}">${label}</button>`).join('')}</div>`;
  const acts = (item, { reply = false } = {}) => {
    const mark = (kind, label, count) => `<button type="button" data-tlk="mark" data-kind="${kind}" aria-pressed="${!!item.marks?.[kind]}" ${kind === 'learned' ? '' : `aria-label="${w[kind]}"`}>${icon(kind)}${label}${label && count ? ' ' : ''}<span class="tlk-n">${count || ''}</span></button>`;
    return `<div class="tlk-acts">${button('answer', `${icon('reply')}<span class="tlk-n">${reply ? '' : item.replies || ''}</span>`, `aria-label="${w.reply}"`)}${mark('like', '', item.likes)}${mark('learned', w.learned, item.learned)}${reply ? '' : `<span class="tlk-quiet">${mark('save', '', 0)}</span>`}<span class="tlk-quiet">${button('menu', icon('menu'), `aria-label="${w.menu}" aria-haspopup="menu"`)}</span></div>`;
  };
  const quoteBox = (item, title, big = false) => !item.quotes?.length ? '' : `<div class="tlk-q${big ? ' is-big' : ''}">${item.quotes.map(text => `<p class="tlk-jp"${KANA.test(text) ? ' lang="ja"' : ''} data-text="${esc(text)}">${esc(text)}</p><p class="tlk-tr" hidden></p>`).join('')}<footer><span${KANA.test(title) ? ' lang="ja"' : ''}>${esc(title)}</span>${locale !== 'ja' && item.quotes.some(text => KANA.test(text)) ? button('translate', w.translate) : ''}${button('keep', w.keep)}</footer></div>`;
  const facts = item => `<time>${esc(ago(item.created, locale))}</time>${item.progress ? `<span>${esc(item.progress.unit === 'done' ? w.finished : fill(w.readTo, { at: place(item.progress, w) }))}</span>` : ''}${item.edited ? `<span>${w.edited}</span>` : ''}`;
  const badges = item => `${item.tag && item.tag !== 'other' ? `<em>${f[item.tag]}</em>` : ''}${item.spoiler ? `<em>${w.spoiler}</em>` : ''}${item.adult ? `<em>${w.adult}</em>` : ''}`;
  const foldHTML = line => `<p class="tlk-fold">${icon('fold')}<span>${esc(line)}</span>${button('unfold', w.open)}</p>`;
  const mineFor = post => screen.name === 'work' ? mine : works[post.id]?.progress || null;
  const closed = post => !memory.opened.has(post.id) && !(screen.name === 'work' && memory.whole) && !!held(post, mineFor(post));

  function postHTML(post) {
    const shut = closed(post), work = screen.name === 'work' ? null : works[post.id], title = work?.title || post.game;
    const body = shut ? foldHTML(heldLine(post, mineFor(post), w)) : `<button type="button" class="tlk-open" data-tlk="open">${post.title ? `<h4>${esc(post.title)}</h4>` : ''}<p>${esc(post.excerpt)}</p></button>${quoteBox(post, title)}${post.pictures ? `<span class="tlk-pics">${icon('picture', 16)}<span class="tlk-n">${post.pictures}</span></span>` : ''}${acts(post)}`;
    const side = !title || screen.name === 'work' ? '' : work ? button('work', cover(work), `class="tlk-pw" aria-label="${esc(title)}"`) : '';
    return `<article class="tlk-post${shut ? ' is-fold' : ''}" data-post="${esc(post.id)}">${who(post.author)}<div class="tlk-b"><header>${name(post.author)}${facts(post)}${title && !work && screen.name !== 'work' ? button('work', esc(title), 'class="tlk-wname" lang="ja"') : ''}${shut ? '' : badges(post)}</header>${body}</div>${side}</article>`;
  }
  const listHTML = list => list.map(postHTML).join('');

  /* ---- 引用的句子：注音、点词、译文 ---- */
  async function dress(root, words = false) {
    const at = turn, lines = [...root.querySelectorAll('.tlk-jp[lang]:not([data-dressed])')];
    if (!lines.length) return [];
    const result = await api('forum_quotes', { language: locale, texts: lines.map(line => line.dataset.text) }).catch(() => null);
    if (!result || !alive(at)) return [];
    lines.forEach((line, i) => { const part = result.lines?.[i]; line.dataset.dressed = ''; if (part?.tokens?.length) line.innerHTML = paragraphHTML(part, esc); });
    fitRuby(root);
    return words ? result.words.map(word => ({ ...word, sentence: lines[word.line]?.dataset.text || '' })) : [];
  }
  function lookable() {
    lookups?.abort(); lookups = new AbortController();
    signal.addEventListener('abort', () => lookups.abort(), { once: true });
    bindTextLookup({ root: host, signal: lookups.signal, blockOf: node => (node.nodeType === 1 ? node : node.parentElement)?.closest?.('.tlk-jp[lang]') || null,
      contextOf: block => ({ title: block.closest('.tlk-q')?.querySelector('footer>span')?.textContent || '' }) });
  }

  /* ---- 登录 ---- */
  const withLogin = next => { if (signedIn) { next(); return; } openLoginDialog({ api, locale, esc, toast, onDone: () => { signedIn = true; if (isCurrent() && !signal.aborted) next(); } }); };
  const oops = error => toast(talkError(error, locale, { adult }));
  const attempt = (run, element) => withLogin(async () => { if (element) element.disabled = true; try { await run(); } catch (error) { if (/UNAUTHORIZED/.test(error?.message)) signedIn = false; oops(error); } finally { if (element) element.disabled = false; } });

  /* ---- 页面 ---- */
  const failed = answer => { host.innerHTML = `<div class="tlk-off"><p>${esc(busyText(answer, locale) || w.offline)}</p>${button('retry', w.retry, 'class="tlk-btn"')}</div>`; };
  const chips = tags => tags.map(tag => `<button type="button" class="tlk-chip" data-tlk="tag" data-id="${tag}" aria-pressed="${memory.tag === tag}">${f[tag]}</button>`).join('');
  const composer = (text, tools) => {
    const own = document.querySelector('[data-top-me] :is(img,.leaderboard-avatar)');
    return `<div class="tlk-line">${own ? `<span class="tlk-av">${own.outerHTML}</span>` : ''}${button('write', text, 'class="tlk-ph"')}<span class="tlk-tools">${tools.map(tool => button('write', `${icon(tool)}${w[tool]}`, `data-panel="${tool}"`)).join('')}</span>${button('write', w.publish, 'class="tlk-go"')}</div>`;
  };
  const params = () => screen.name === 'work' ? { work: screen.id || '', game: screen.title, sort: memory.sort, tag: memory.tag }
    : query ? { q: query, sort: memory.sort } : { sort: memory.sort, tag: memory.tag, follow: memory.lens === 'follow', saved: memory.lens === 'saved', mine: memory.lens === 'mine' };
  const learn = answer => { images = { ...images, ...answer.avatars }; works = { ...works, ...answer.works }; for (const post of answer.posts || []) posts.set(post.id, post); signedIn = answer.signedIn === true; };

  async function home() {
    const at = ++turn;
    host.innerHTML = `<div class="tlk tlk-home"><div class="tlk-main">${composer(w.say, ['picture', 'quote', 'work'])}<div class="tlk-filter"></div><div class="tlk-list" aria-live="polite"><span class="spinner"></span></div></div><aside class="tlk-side"><section data-mine hidden></section><section data-others></section></aside></div>`;
    filters(); lookable();
    void api('forum_works', { limit: 4 }).then(list => {
      const box = host.querySelector('[data-mine]');
      if (!alive(at) && !box?.isConnected || !box || !list?.length) return;
      box.hidden = false;
      box.innerHTML = `<h3>${w.reading}</h3><ul class="tlk-near">${list.map(work => `<li><button type="button" data-tlk="work" data-key="${esc(work.key)}" data-id="${esc(work.id || '')}" data-title="${esc(work.title)}">${cover(work, 'is-s')}<span><b lang="ja">${esc(work.title)}</b><small>${esc(reached(work))}</small></span></button></li>`).join('')}</ul>`;
    }).catch(() => {});
    void o.side?.().then(html => { const box = host.querySelector('[data-others]'); if (box && html) { box.innerHTML = html; o.bindSide?.(box); } }).catch(() => {});
    await load(at);
  }
  const reached = work => work.progress ? work.progress.unit === 'done' ? w.finished : fill(w.readTo, { at: place(work.progress, w) }) : work.characters ? fill(w.characters, { n: work.characters.toLocaleString() }) : '';
  function filters() {
    const box = host.querySelector('.tlk-filter'); if (!box) return;
    const sorts = segment('sort', [['new', w.latest], ['hot', w.hot]], memory.sort);
    if (screen.name === 'work') { box.innerHTML = `${mine ? segment('whole', [['', w.upTo], ['1', w.whole]], memory.whole ? '1' : '') : ''}${sorts}${chips(['question', 'guide', 'share'])}`; return; }
    box.innerHTML = `${sorts}${query ? '' : chips(TAGS)}${query ? '' : `<span class="tlk-lens">${[['follow', w.followed], ['saved', w.saved], ['mine', w.mine]].map(([id, label]) => `<button type="button" class="tlk-chip" data-tlk="lens" data-id="${id}" aria-pressed="${memory.lens === id}">${label}</button>`).join('')}${memory.lens === 'mine' ? button('hidden', w.hidden, 'class="tlk-chip"') : ''}</span>`}`;
  }
  /* 列表：换排序、分类只换这一块 */
  async function load(at = ++turn, more = false) {
    const box = host.querySelector('.tlk-list'); if (!box) return null;
    page = more ? page + 1 : 0;
    if (!more) box.classList.add('is-busy');
    const answer = await api('forum_list', { ...params(), page }).catch(() => null);
    if (!alive(at) || !box.isConnected) return null;
    box.classList.remove('is-busy');
    if (answer?.state === 'login') { signedIn = false; memory.lens = ''; filters(); return load(); }
    if (answer?.state !== 'ok') { if (more) { page--; toast(w.offline); } else box.innerHTML = `<div class="tlk-off"><p>${esc(busyText(answer, locale) || w.offline)}</p>${button('reload', w.retry, 'class="tlk-btn"')}</div>`; return null; }
    learn(answer);
    box.querySelector('[data-tlk=more]')?.remove();
    const html = listHTML(answer.posts) + (answer.more ? button('more', w.more, 'class="tlk-btn tlk-more"') : '');
    if (more) box.insertAdjacentHTML('beforeend', html);
    else box.innerHTML = html || `<p class="tlk-none">${query ? w.emptySearch : w.empty}</p>`;
    o.bindPeople?.(box, images); void dress(box);
    return answer;
  }

  /* ---- 作品的讨论区 ---- */
  async function work() {
    const at = ++turn, local = await api('forum_work', { key: screen.key || '', work: screen.id || '', title: screen.title || '' }).catch(() => null);
    if (!alive(at)) return;
    if (local) screen = { ...screen, key: local.key, id: screen.id || local.id || '', title: screen.title || local.title, type: local.type };
    mine = local?.progress || null;
    host.innerHTML = `<div class="tlk tlk-wk">${o.inDetail ? '' : `<header class="tlk-wkhead">${local ? button('library', cover(local, 'is-s'), `aria-label="${esc(screen.title)}"`) : ''}<h3 lang="ja">${esc(screen.title)}</h3></header>`}<div class="tlk-main">${composer(w.sayWork, ['picture', 'quote'])}<div class="tlk-filter"></div><div class="tlk-list" aria-live="polite"><span class="spinner"></span></div></div><aside class="tlk-side"><section class="tlk-follow"><span data-readers></span><span data-follow></span></section><section data-rail hidden></section></aside></div>`;
    filters(); lookable();
    void o.readers?.(screen.title).then(n => { const box = host.querySelector('[data-readers]'); if (box && n > 0) box.textContent = fill(w.readers, { n: n.toLocaleString() }); }).catch(() => {});
    rail(await load(at));
  }
  const followButton = on => `<button type="button" class="tlk-btn" data-tlk="follow" aria-pressed="${on}">${icon(on ? 'ok' : 'plus', 16)}${on ? w.following : w.follow}</button>`;
  /* 读到哪：帖子都在眼前时才数得准，还有下一页就不画 */
  function rail(answer) {
    if (!answer) return;
    const follow = host.querySelector('[data-follow]'); if (follow && screen.id) follow.innerHTML = followButton(answer.following === true);
    const box = host.querySelector('[data-rail]'), marked = answer.posts.filter(post => post.progress && mine && (post.progress.unit === mine.unit || post.progress.unit === 'done'));
    if (!box) return;
    box.hidden = !mine || mine.unit === 'done' || answer.more || page > 0 || !!memory.tag || !marked.length;
    if (box.hidden) return;
    const after = marked.filter(post => post.progress.unit === 'done' || post.progress.value > mine.value).length, same = marked.filter(post => post.progress.value === mine.value && post.progress.unit === mine.unit).length, before = marked.length - after - same;
    box.innerHTML = `<h3>${w.rail}</h3><ol class="tlk-rail">${before ? `<li class="is-past"><b>${w.before}</b><span>${fill(w.count, { n: before })}</span></li>` : ''}<li class="is-here"><b>${w.here}</b><span>${esc(place(mine, w))}</span></li>${after ? `<li><b>${w.after}</b><span>${fill(w.heldBack, { n: after })}</span></li>` : ''}</ol>`;
  }

  /* ---- 一条帖子 ---- */
  async function thread({ keep = false } = {}) {
    const at = ++turn;
    if (!keep) host.innerHTML = '<div class="lb-loading"><span class="spinner"></span></div>';
    const data = await api('forum_get', { id: screen.id }).catch(() => null);
    if (!alive(at)) return;
    if (data?.state !== 'ok') { if (data?.error === 'NOT_FOUND') { toast(f.NOT_FOUND); back(); } else failed(data); return; }
    images = { ...images, ...data.avatars }; works = { ...works, ...data.works }; signedIn = data.signedIn === true;
    const post = data.post, item = works[post.id], title = item?.title || post.game, shut = closed(post);
    posts = new Map([[post.id, post], ...data.replies.map(reply => [reply.id, reply])]);
    const byId = new Map(data.replies.map(reply => [reply.id, reply])), quotes = [post, ...data.replies].some(one => one.quotes?.length);
    const replyHTML = (reply, inside = false) => {
      const gone = ['deleted', 'adult', 'hidden'].find(key => reply[key] === true && !reply.author);
      if (gone) return `<article class="tlk-rep is-gone${inside ? ' is-in' : ''}"><p>${{ deleted: w.replyDeleted, adult: w.replyAdult, hidden: w.replyHidden }[gone]}</p></article>`;
      const shutReply = reply.spoiler && !reply.author.mine && !memory.opened.has(reply.id), to = inside && reply.replyTo ? byId.get(reply.replyTo.id)?.author?.name || reply.mention?.name : '';
      const op = reply.author.mine ? post.author.mine : !!reply.author.pid && reply.author.pid === post.author.pid;
      return `<article class="tlk-rep${inside ? ' is-in' : ''}" data-reply="${esc(reply.id)}">${who(reply.author, 'is-s')}<div class="tlk-b"><header>${name(reply.author)}${op ? `<em>${w.op}</em>` : ''}${facts(reply)}${reply.floor ? `<span class="tlk-floor">${fill(w.floor, { n: reply.floor })}</span>` : ''}</header>${shutReply ? foldHTML(w.foldSpoiler) : `<div class="tlk-text">${to ? `<p>${`<u>@${esc(to)}</u> `}${paragraphs(reply.body, esc).slice(3)}` : paragraphs(reply.body, esc)}</div>${quoteBox(reply, title)}${galleryHTML(reply.images, data.pictures, locale)}${acts(reply, { reply: true })}`}</div></article>`;
    };
    host.innerHTML = `<div class="tlk tlk-thread${title ? '' : ' no-work'}${quotes ? '' : ' no-words'}">${o.back ? button('back', `${icon('back', 16)}${w.back}`, 'class="tlk-back"') : ''}${title ? `<aside class="tlk-work">${item ? button('library', cover(item, 'is-l'), `aria-label="${esc(title)}"`) : ''}<h3 lang="ja">${esc(title)}</h3>${button('work', w.toWork, 'class="tlk-btn"')}</aside>` : ''}
      <div class="tlk-main"><article class="tlk-hd" data-post="${esc(post.id)}"><header>${who(post.author)}<div>${name(post.author)}${facts(post)}${shut ? '' : badges(post)}</div></header>${shut ? foldHTML(heldLine(post, mineFor(post), w)) : `${post.title ? `<h2>${esc(post.title)}</h2>` : ''}<div class="tlk-text">${paragraphs(post.body, esc)}</div>${quoteBox(post, title, true)}${galleryHTML(post.images, data.pictures, locale)}${acts(post)}`}</article>
      ${shut ? '' : `<div class="tlk-reps">${floors(data.replies).map(({ root, inside }) => replyHTML(root) + inside.map(reply => replyHTML(reply, true)).join('')).join('')}</div>${answerBox()}`}</div>
      ${quotes && !shut ? '<aside class="tlk-side"><section data-words hidden></section></aside>' : ''}</div>`;
    bindGallery(host, data.pictures, locale); o.bindPeople?.(host, images); lookable();
    wordsPanel(await dress(host, true));
  }
  let found = [], target = null;
  const answerBox = () => `<form class="tlk-line is-reply" data-answer><div class="tlk-to" hidden></div><textarea rows="1" maxlength="2000" placeholder="${w.answer}" aria-label="${w.answer}"></textarea><span class="tlk-tools">${['picture', 'quote'].map(tool => button('compose-reply', `${icon(tool)}${w[tool]}`, `data-panel="${tool}"`)).join('')}</span><button type="submit" class="tlk-go">${w.send}</button></form>`;
  function wordsPanel(list) {
    const box = host.querySelector('[data-words]'); found = list; if (!box || !list.length) return;
    const left = list.filter(word => !word.saved).length;
    box.hidden = false;
    box.innerHTML = `<h3>${w.words}</h3><ul class="tlk-words">${list.map((word, i) => `<li><div><b lang="ja">${esc(word.base)}</b>${word.reading && word.reading !== word.base ? `<small lang="ja">${esc(word.reading)}</small>` : ''}<span>${esc(word.gloss)}</span></div><button type="button" class="tlk-btn${word.saved ? ' is-has' : ''}" data-tlk="take" data-at="${i}" ${word.saved ? 'disabled' : ''}>${icon(word.saved ? 'ok' : 'plus', 16)}${word.saved ? w.taken : w.take}</button></li>`).join('')}</ul>${left > 1 ? button('take-all', fill(w.takeAll, { n: left }), 'class="tlk-btn is-wide"') : ''}`;
  }
  const take = async word => { await api('forum_word_save', { base: word.base, surface: word.surface, sentence: word.sentence }); word.saved = true; };
  const aim = reply => {
    target = reply; const form = host.querySelector('[data-answer]'), box = form?.querySelector('.tlk-to'); if (!box) return;
    box.hidden = !reply; box.innerHTML = reply ? `<span>${esc(fill(w.to, { name: reply.author.name }))}</span>${button('aim-off', icon('close', 14), `aria-label="${w.cancel}"`)}` : '';
    if (reply) form.querySelector('textarea').focus();
  };
  const replyExtras = () => target ? { replyTo: target.id, mention: target.id } : {};

  /* ---- 去哪 ---- */
  const scroller = () => { for (let node = host.parentElement; node; node = node.parentElement) if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node; return document.scrollingElement; };
  let returnTo = null;
  const draw = () => { closeMenu(); target = null; o.onScreen?.(screen); return screen.name === 'thread' ? thread() : screen.name === 'work' ? work() : home(); };
  const go = next => {
    if (next.name === 'thread') returnTo = { screen, top: scroller().scrollTop };
    screen = next; o.push?.(next); const done = draw(); if (!o.inDetail || next.name === 'thread') scroller().scrollTop = o.inDetail ? scroller().scrollTop + host.getBoundingClientRect().top - scroller().getBoundingClientRect().top - 96 : 0; return done;
  };
  async function back() { const to = returnTo || { screen: o.base || { name: 'home' }, top: 0 }; returnTo = null; screen = to.screen; await draw(); scroller().scrollTop = to.top; }
  const search = words => { query = [...words.trim()].slice(0, 40).join(''); if (screen.name !== 'home') { screen = { name: 'home' }; return draw(); } filters(); return load(); };

  /* ---- 更多菜单 ---- */
  function closeMenu() { menu?.remove(); menu = null; }
  function openMenu(opener, item, replyId) {
    const open = menu?.parentElement === opener.parentElement; closeMenu(); if (open) return;
    const rows = item.author.mine ? [['edit', w.edit], ['remove', w.remove]] : [['report', w.report], ...(replyId ? [] : [['hide-post', w.hidePost]]), ['hide-person', w.hidePerson]];
    menu = document.createElement('div'); menu.className = 'tlk-menu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = rows.map(([act, label]) => button(act, label, 'role="menuitem"')).join('');
    opener.after(menu); menu.querySelector('button').focus({ preventScroll: true });
  }
  const gone = async item => { toast(w.hiddenDone); if (screen.name === 'thread' && item.id === screen.id) await back(); else if (screen.name === 'thread') await thread({ keep: true }); else await load(); };

  const itemOf = element => { const reply = element.closest('[data-reply]')?.dataset.reply || '', id = element.closest('[data-post]')?.dataset.post || screen.id; return { id, reply, item: posts.get(reply || id) }; };
  const compose = (extra = {}) => withLogin(() => openCompose({ api, locale, esc, toast, adult, ...extra }));
  const workOf = () => screen.name === 'work' ? { key: screen.key, id: screen.id, type: screen.type, title: screen.title, progress: mine } : null;

  const act = {
    write: el => compose({ panel: el.dataset.panel || '', work: workOf(), onDone: () => { if (screen.name === 'home') { memory.sort = 'new'; memory.tag = memory.lens = ''; filters(); } void load().then(rail); } }),
    sort: el => { memory.sort = el.dataset.id; filters(); void load().then(rail); },
    tag: el => { memory.tag = memory.tag === el.dataset.id ? '' : el.dataset.id; filters(); void load().then(rail); },
    whole: el => { memory.whole = el.dataset.id === '1'; filters(); void load().then(rail); },
    lens: el => { const set = () => { memory.lens = memory.lens === el.dataset.id ? '' : el.dataset.id; filters(); void load(); }; if (memory.lens === el.dataset.id) set(); else withLogin(set); },
    hidden: () => hiddenDialog(), more: el => { el.disabled = true; void load(turn, true).then(answer => { if (!answer) el.disabled = false; }); },
    retry: () => draw(), reload: () => load(), back: () => back(),
    open: el => go({ name: 'thread', id: itemOf(el).id }),
    unfold: el => { const { id, reply } = itemOf(el); memory.opened.add(reply || id); if (screen.name === 'thread') { void thread({ keep: true }); return; } const card = el.closest('.tlk-post'), slot = document.createElement('div'); slot.innerHTML = postHTML(posts.get(id)); const next = slot.firstElementChild; card.replaceWith(next); o.bindPeople?.(next, images); void dress(next); next.querySelector('.tlk-open')?.focus({ preventScroll: true }); },
    work: el => { const local = works[itemOf(el).id], post = posts.get(itemOf(el).id); go(el.dataset.title ? { name: 'work', key: el.dataset.key, id: el.dataset.id, title: el.dataset.title } : { name: 'work', key: local?.key || '', id: post?.work?.id || local?.id || '', type: post?.work?.type || local?.type, title: post?.game || local?.title || '' }); },
    library: () => { const key = screen.name === 'work' ? screen.key : works[screen.id]?.key; if (key) o.openWork?.(key); },
    answer: el => { const { id, reply, item } = itemOf(el); if (screen.name !== 'thread') { go({ name: 'thread', id }); return; } withLogin(() => { aim(reply ? item : null); host.querySelector('[data-answer] textarea')?.focus(); }); },
    'aim-off': () => aim(null),
    'compose-reply': el => { const box = host.querySelector('[data-answer] textarea'); compose({ panel: el.dataset.panel, reply: { id: screen.id, to: target, ...replyExtras() }, text: box.value, onDone: () => { void thread({ keep: true }); } }); },
    mark: el => attempt(async () => {
      const { id, reply, item } = itemOf(el), kind = el.dataset.kind, on = el.getAttribute('aria-pressed') !== 'true';
      const answer = await api('forum_mark', { id, reply, kind, on });
      item.marks = { ...item.marks, [kind]: on }; item.likes = answer.likes; item.learned = answer.learned;
      el.setAttribute('aria-pressed', String(on)); el.querySelector('.tlk-n').textContent = (kind === 'like' ? answer.likes : kind === 'learned' ? answer.learned : 0) || '';
    }, el),
    follow: el => attempt(async () => { const on = el.getAttribute('aria-pressed') !== 'true', answer = await api('forum_work_follow', { work: screen.id, on }); el.outerHTML = followButton(answer.following); }, el),
    menu: el => { const { item, reply } = itemOf(el); openMenu(el, item, reply); },
    edit: el => { const { id, reply, item } = itemOf(el); closeMenu(); const full = screen.name === 'thread' ? Promise.resolve(item) : api('forum_get', { id }).then(answer => answer.post); void full.then(post => compose({ edit: { id, reply, post }, onDone: () => screen.name === 'thread' ? thread({ keep: true }) : load() })).catch(oops); },
    remove: el => { if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = w.removeSure; return; } const { id, reply } = itemOf(el); void attempt(async () => { await api('forum_delete', { id, reply }); closeMenu(); toast(w.removed); if (screen.name === 'thread' && !reply) await back(); else if (reply) await thread({ keep: true }); else await load(); }, el); },
    'hide-post': el => { const { id, item } = itemOf(el); closeMenu(); attempt(async () => { await api('forum_hide', { kind: 'post', id, on: true }); await gone(item); }); },
    'hide-person': el => { const { id, reply, item } = itemOf(el); closeMenu(); attempt(async () => { await api('forum_hide', { kind: 'person', id: reply || id, on: true }); await gone(item); }); },
    report: el => { const { id, reply } = itemOf(el); closeMenu(); withLogin(() => reportDialog(id, reply)); },
    translate: async el => {
      const box = el.closest('.tlk-q'), lines = [...box.querySelectorAll('.tlk-tr')], texts = [...box.querySelectorAll('.tlk-jp')].map(line => line.dataset.text);
      if (!lines[0].dataset.ready) { el.disabled = true; try { const answer = await api('daily_translate', { texts, target: locale }), out = Array.isArray(answer) ? answer : answer?.texts; lines.forEach((line, i) => { line.textContent = out?.[i] || ''; }); lines[0].dataset.ready = '1'; } catch { toast(w.offline); return; } finally { el.disabled = false; } }
      const show = lines[0].hidden; lines.forEach(line => { line.hidden = !show || !line.textContent; }); el.textContent = show ? w.hide : w.translate;
    },
    keep: async el => { const box = el.closest('.tlk-q'), { id } = itemOf(el), key = screen.name === 'work' ? screen.key : works[id]?.key; el.disabled = true;
      try { for (const [i, line] of [...box.querySelectorAll('.tlk-jp')].entries()) await api('sentence_save', { text: line.dataset.text, translation: box.querySelectorAll('.tlk-tr')[i]?.textContent || '', source: 'manual', ...(key?.startsWith('game:') ? { gameId: key.slice(5) } : {}) }); el.textContent = w.kept; } catch (error) { el.disabled = false; oops(error); } },
    take: async el => { const word = found[Number(el.dataset.at)]; el.disabled = true; try { await take(word); wordsPanel(found); } catch (error) { el.disabled = false; oops(error); } },
    'take-all': async el => { el.disabled = true; let failures = 0; for (const word of found.filter(one => !one.saved)) await take(word).catch(() => { failures++; }); wordsPanel(found); if (!failures) toast(w.tookAll); }
  };

  /* ---- 小窗口：举报、不看的 ---- */
  function dialog(title, body) {
    const box = document.createElement('dialog'); box.className = 'tlk-small';
    box.innerHTML = `<header><h3>${title}</h3><button type="button" data-close aria-label="${w.close}">${icon('close')}</button></header>${body}`;
    (o.dialogHost || document.body).append(box); box.addEventListener('close', () => box.remove(), { once: true }); box.querySelector('[data-close]').onclick = () => box.close(); signal.addEventListener('abort', () => box.close(), { once: true }); box.showModal(); return box;
  }
  function reportDialog(id, reply) {
    const kinds = ['spoiler', ...(adult ? ['adult'] : []), 'harassment', 'spam', 'nudity', 'discrimination', 'racism', 'other'];
    const box = dialog(w.reportTitle, `<div class="tlk-reasons">${kinds.map(kind => `<label><input type="radio" name="kind" value="${kind}"><span>${w.reasons[kind]}</span></label>`).join('')}</div><input type="text" class="tlk-input" maxlength="200" placeholder="${w.reasonMore}" aria-label="${w.reasonMore}"><footer><button type="button" class="tlk-go" disabled>${w.report}</button></footer>`);
    const send = box.querySelector('.tlk-go'); box.querySelector('.tlk-reasons').onchange = () => { send.disabled = false; };
    send.onclick = async () => { send.disabled = true; try { await api('forum_report', { id, reply, kind: box.querySelector('input[name=kind]:checked').value, reason: box.querySelector('.tlk-input').value.trim() }); box.close(); toast(w.reported); } catch (error) { send.disabled = false; oops(error); } };
  }
  function hiddenDialog() {
    withLogin(async () => {
      const answer = await api('forum_hides').catch(error => { oops(error); return null; }); if (!answer) return;
      const box = dialog(w.hidden, answer.hides.length ? `<ul class="tlk-hides">${answer.hides.map(one => `<li><span>${esc(one.name || w.hidePost)}</span><button type="button" class="tlk-btn" data-id="${esc(one.id)}" data-kind="${one.kind}">${w.showAgain}</button></li>`).join('')}</ul>` : `<p class="tlk-none">${w.nobodyHidden}</p>`);
      box.querySelectorAll('[data-id]').forEach(el => { el.onclick = async () => { el.disabled = true; try { await api('forum_hide', { kind: el.dataset.kind, id: el.dataset.id, on: false }); el.closest('li').remove(); } catch (error) { el.disabled = false; oops(error); } }; });
      box.addEventListener('close', () => { if (screen.name === 'home' && isCurrent()) void load(); }, { once: true });
    });
  }

  host.addEventListener('click', event => { const el = event.target.closest('[data-tlk]'); if (el && host.contains(el) && !el.disabled) act[el.dataset.tlk]?.(el, event); }, { signal });
  host.addEventListener('submit', event => {
    const form = event.target.closest('[data-answer]'); if (!form) return; event.preventDefault();
    const box = form.querySelector('textarea'), send = form.querySelector('[type=submit]'), text = box.value.trim(); if (!text) { box.focus(); return; }
    attempt(async () => { send.textContent = w.sending; try { await api('forum_reply', { id: screen.id, body: text, ...replyExtras() }); toast(w.replied); target = null; await thread({ keep: true }); } finally { if (send.isConnected) send.textContent = w.send; } }, send);
  }, { signal });
  host.addEventListener('input', event => { if (event.target.matches?.('[data-answer] textarea')) { event.target.style.height = 'auto'; event.target.style.height = Math.min(200, event.target.scrollHeight) + 'px'; } }, { signal });
  document.addEventListener('pointerdown', event => { if (menu && !menu.contains(event.target) && !event.target.closest('[data-tlk=menu]')) closeMenu(); }, { capture: true, signal });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu) { const opener = menu.previousElementSibling; closeMenu(); opener?.focus(); } }, { signal });

  return {
    async open(next, info = {}) { signedIn = info.signedIn === true; adult = info.adult === true; screen = next?.name ? next : o.base || { name: 'home' }; const writing = screen.compose === true; if (writing) screen = { name: 'home' }; const done = draw(); if (writing) act.write({ dataset: {} }); await done; },
    search, stop() { turn++; stop.abort(); lookups?.abort(); closeMenu(); }
  };
}

/* 社区 › 交流 */
let current = null;
export async function mountTalk(pageElement, o, info, start) {
  current?.stop();
  const w = talkWords(o.locale), sub = pageElement.querySelector('.lb-subrow'), tools = pageElement.querySelector('.lb-toprow-end');
  if (sub) { sub.innerHTML = ''; sub.hidden = true; }
  const talk = current = createTalk(pageElement.querySelector('.lb-body'), { ...o, onScreen: screen => { if (tools) tools.hidden = screen.name === 'thread'; } });
  if (tools) {
    tools.innerHTML = `<label class="tlk-search">${icon('search', 16)}<input type="search" maxlength="40" placeholder="${w.search}" aria-label="${w.search}" autocomplete="off" spellcheck="false"></label>`;
    const box = tools.querySelector('input'); let timer = 0, last = '';
    const run = () => { clearTimeout(timer); if (box.value.trim() === last) return; last = box.value.trim(); void talk.search(last); };
    box.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) run(); }; box.oninput = () => { clearTimeout(timer); if (!box.value.trim()) run(); else timer = setTimeout(run, 700); };
  }
  await talk.open(start, info);
}
