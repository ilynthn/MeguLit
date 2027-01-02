// SPDX-License-Identifier: GPL-3.0-or-later
/* 影视在库里的详情页：头部、标签栏、存过的词和句子都是游戏、小说、漫画那一套（detail-head.js、detail-collect.js），
   这里只管分季和分集：每集一行，画面、第几集、名字、多长、看到哪、简介。 */
import { detailHeadHTML, detailStickyHTML, detailTabsHTML, bindDetailHead } from './detail-head.js';
import './library-book-head.js';
import { mountDifficulty } from './difficulty.js';
import { metaLine } from './meta-line.js';
import { openPlayer } from './video-player.js';
import { videoWords, videoError, clock, episodeName, episodeAbout, workSummary } from './video-i18n.js';
import { episodeTitle, episodeLine } from './episode-title.js';
import { dialogOf, connectServer, relocate, openLink, shrink } from './video-page.js';

const ROWS = 10, FORMS = ['anime', 'series', 'film'], THUMB = 400;

export async function mountVideoDetail(box, { api, invoke, locale, esc, toast, id, isCurrent = () => true, onRemoved = () => {}, onChanged = () => {}, openWork = () => {}, relativeTime = () => '' }) {
  const w = videoWords(locale), life = new AbortController(), { signal } = life, view = 'detail-' + Date.now(), collect = { words: {}, sentences: {} };
  let player = null, unbind = null, near = null, stopRecords = () => {}, expanded = false, data = null, tab = 'info', turn = 0;
  const oops = error => { if (error?.message !== 'VIDEO_CANCELLED') toast(videoError(error, locale)); };
  const dead = () => signal.aborted || !isCurrent();
  const button = (act, label) => `<button type="button" data-act="${act}">${esc(label)}</button>`;
  const named = one => episodeLine(one, data.work, locale, w.episodeNumber) || one.title;
  const titled = one => { const { main, sub, lang } = episodeTitle(one, data.work, locale); return `<b${lang ? ` lang="${lang}"` : ''}>${esc(main || episodeName(one, data.work, locale))}</b>${sub ? `<small class="vd-told">${esc(sub)}</small>` : ''}`; };
  const share = one => one.progress?.finished ? 1 : one.progress?.duration ? Math.min(1, one.progress.seconds / one.progress.duration) : 0;

  async function draw() {
    const mine = ++turn, fresh = await api('video_detail', { id });
    if (dead() || mine !== turn) return;
    data = fresh;
    const { work, episodes, resume } = data, at = Math.max(0, episodes.findIndex(one => one.id === resume.episode)), now = episodes[at], started = episodes.some(one => one.progress), many = episodes.length > 1;
    const left = now?.progress && !now.progress.finished ? now.progress.duration - now.progress.seconds : 0;
    const menu = started ? button('restart', w.restart) : '';
    const settings = button('rename', w.rename) + button('form', w.form) + button('find', w.find) + (work.source === 'link' ? button('join', w.join) + button('relink', w.relink) : '') + (work.source === 'local' ? button('relocate', w.relocate) : '') + button('remove', w.remove);
    const primary = { label: started ? w.resume : w.watch, at: started && many ? w.episodeNumber(now.number ?? at + 1) : '', attrs: { 'data-act': 'play' }, last: work.openedAt ? { label: w.lastWatched, value: relativeTime(work.openedAt) } : null };
    const head = { esc, locale, kind: 'book', title: work.title, primary, launchMenu: menu, settings, info: false };
    const given = [work.original && work.original !== work.title ? { html: `<span lang="ja">${esc(work.original)}</span>` } : '', work.year, FORMS.includes(work.form) ? w.forms[work.form] : '', many ? w.episodeCount(episodes.length) : now?.minutes ? w.minutes(now.minutes) : ''];
    unbind?.(); near?.disconnect(); stopRecords(); stopRecords = () => {};
    box.innerHTML = `<article class="nv-detail nv-book-detail vd">${detailStickyHTML({ ...head, thumb: work.cover })}
      ${detailHeadHTML({ ...head, cover: '', titleTag: 'h2', className: 'dh-bookhead', secondary: work.listed ? [] : [{ label: w.addToLibrary, attrs: { 'data-act': 'keep' } }],
    sub: `<span data-vd-facts>${metaLine(given, esc)}</span>` })}
      ${detailTabsHTML({ esc, attr: 'data-vd-tab', className: 'nv-detail-tabs', current: tab === 'info' ? 'overview' : tab, tabs: [{ id: 'overview', value: 'info', label: many ? w.episodes : w.about }, { id: 'words', label: w.words }, { id: 'sentences', label: w.sentences }] })}
      <div class="nv-detail-layout"><div class="vd-info">${workSummary(work, locale) ? `<p class="vd-summary">${esc(workSummary(work, locale))}</p>` : ''}${episodeList(work, episodes, at, started)}</div><div class="nv-detail-side vd-side" hidden><aside class="detail-aside"><div class="detail-technical"></div></aside></div><div class="vd-records" hidden></div></div></article>`;
    const grid = box.querySelector('.dh-grid'), cover = document.createElement('div');
    cover.className = 'lbh-cover'; cover.style.setProperty('--lbh-h', '320px');
    cover.innerHTML = work.cover ? `<img src="${esc(work.cover)}" alt="" draggable="false">` : `<span class="lbh-plain"><b>${esc(work.title)}</b></span>`;
    const img = cover.querySelector('img');
    if (img) void img.decode().then(() => { const wide = img.naturalWidth > img.naturalHeight; cover.classList.toggle('is-wide', wide); if (wide) cover.style.setProperty('--lbh-h', '240px'); }).catch(() => {});
    grid.prepend(cover);
    if (started) box.querySelector('.dh-title').insertAdjacentHTML('beforeend', `<div class="lbh-progress"><span>${metaLine([many ? named(now) : '', left ? w.left(clock(left)) : now.progress?.finished ? w.watched : ''], esc)}</span>${left ? `<span class="lbh-meter" aria-hidden="true"><i style="width:${(share(now) * 100).toFixed(1)}%"></i></span>` : ''}</div>`);
    /* 影视没有作品横幅可找，不去问 */
    unbind = bindDetailHead(box.querySelector('.dh'), { api: (action, params) => action === 'detail_banner' ? Promise.resolve(null) : api(action, params), kind: 'book', id: 'video:' + id, locale, toast, sticky: box.querySelector('[data-dh-sticky]'), glow: work.cover || '' });
    near = new IntersectionObserver(entries => { for (const one of entries) if (one.isIntersecting) { near.unobserve(one.target); void thumb(one.target); } }, { rootMargin: '400px 0px' });
    for (const one of box.querySelectorAll('[data-thumb]')) near.observe(one);
    void showTab(tab); void bangumi(work);
    const facts = box.querySelector('[data-vd-facts]');
    void mountDifficulty(facts, { api, item: 'book:video:' + id, locale, isCurrent: () => !dead() });
  }
  /* 对着哪个 Bangumi 条目、我的评分：和游戏、小说同一份，没连接就不占地方 */
  async function bangumi(work) {
    const side = box.querySelector('.vd-side'), host = side.querySelector('.detail-technical');
    try { await (await import('./bangumi-detail.js')).mountBangumiRow({ host, api, item: 'book:video:' + id, title: work.original || work.title, locale, esc, toast, isCurrent: () => !dead() && host.isConnected }); } catch { /* 问不到就不显示 */ }
    if (host.isConnected && host.childElementCount) { side.dataset.ready = ''; side.hidden = tab !== 'info'; side.parentElement.classList.toggle('has-side', !side.hidden); }
  }
  function episodeList(work, episodes, at, started) {
    const seasons = work.seasons || [];
    if (episodes.length < 2 && seasons.length < 2) return '';
    const first = expanded || episodes.length <= ROWS ? 0 : Math.max(0, Math.min(at - 1, episodes.length - ROWS)), shown = expanded ? episodes : episodes.slice(first, first + ROWS);
    const pick = seasons.length < 2 ? '' : seasons.length <= 6 ? `<div class="mg-seg vd-seasons" role="radiogroup" aria-label="${esc(w.seasons)}">${seasons.map(one => `<button type="button" role="radio" data-season="${esc(one.id)}" aria-checked="${one.id === work.season}">${esc(one.title)}</button>`).join('')}</div>`
      : `<select class="vd-seasons" aria-label="${esc(w.seasons)}">${seasons.map(one => `<option value="${esc(one.id)}"${one.id === work.season ? ' selected' : ''}>${esc(one.title)}</option>`).join('')}</select>`;
    const row = (one, index) => {
      const here = started && index === at, kind = one.still ? 'still' : one.picture ? 'picture' : '', minutes = one.minutes || Math.round((one.progress?.duration || 0) / 60);
      const state = here && share(one) < 1 ? one.progress ? w.left(clock(one.progress.duration - one.progress.seconds)) : w.nextUp : one.progress?.finished ? w.watched : minutes ? w.minutes(minutes) : '';
      return `<li><button type="button" class="vd-ep${here ? ' is-at' : one.progress?.finished ? ' is-seen' : ''}" data-episode="${esc(one.id)}"${here ? ' aria-current="true"' : ''}><span class="vd-no">${Number.isFinite(one.number) ? one.number : index + 1}</span>
        <span class="vd-pic"${kind ? ` data-thumb="${kind}" data-at="${index}"` : ''}>${share(one) ? `<i class="vh-meter"><i style="width:${(share(one) * 100).toFixed(1)}%"></i></i>` : ''}</span><span class="vd-say">${titled(one)}${episodeAbout(one, work, locale) ? `<span>${esc(episodeAbout(one, work, locale))}</span>` : ''}</span><small>${esc(state)}</small></button></li>`;
    };
    return `${pick}<ol class="vd-episodes" data-pictures="${shown.some(one => one.still || one.picture)}">${shown.map((one, index) => row(one, first + index)).join('')}</ol>${episodes.length > ROWS ? `<button type="button" class="mg-btn vd-all" data-act="all" aria-expanded="${expanded}">${esc(expanded ? w.less : w.all)}</button>` : ''}`;
  }
  /* 停下的那一帧在本机；服务器的剧照先看缓存，新取的缩小了再存 */
  async function thumb(place) {
    const one = data.episodes[place.dataset.at], ask = { connection: data.work.origin, id: one.picture };
    try {
      let url = '';
      if (place.dataset.thumb === 'still') url = (await api('video_still', { id, episode: one.id })).data;
      else { const { data: got, kept } = await api('video_picture', { ...ask, view }); url = got && !kept ? await shrink(got, THUMB) : got; if (url && !kept) void api('video_poster', { ...ask, data: url }).catch(() => {}); }
      if (url && place.isConnected) place.insertAdjacentHTML('afterbegin', `<img src="${esc(url)}" alt="" draggable="false">`);
    } catch { /* 没有剧照就留着底色 */ }
  }
  async function showTab(next) {
    tab = next;
    const info = box.querySelector('.vd-info'), host = box.querySelector('.vd-records');
    box.querySelectorAll('[data-vd-tab]').forEach(one => one.setAttribute('aria-selected', String(one.dataset.vdTab === tab)));
    info.hidden = tab !== 'info'; const side = box.querySelector('.vd-side'); side.hidden = info.hidden || !('ready' in side.dataset); side.parentElement.classList.toggle('has-side', !side.hidden); host.hidden = tab === 'info'; stopRecords(); stopRecords = () => {}; host.replaceChildren();
    if (tab === 'info') return;
    const mounted = await import('./detail-collect.js');
    if (dead() || tab !== next || !host.isConnected) return;
    stopRecords = (next === 'words' ? mounted.mountWords(host, { words: data.words, counts: data.wordCounts, locale, esc, state: collect.words, canLaunch: false })
      : mounted.mountSentences(host, { sentences: data.sentences, locale, esc, state: collect.sentences, api, gameId: '', toast, canLaunch: false, onRemoved: gone => { data.sentences = data.sentences.filter(one => one.id !== gone); void showTab('sentences'); } })) || (() => {});
  }
  /* 还没查过资料的查一次：各集的中文名、简介 */
  async function learn() {
    const { info } = data.work, { matched } = info?.bangumi || info?.asked ? {} : await api('video_lookup', { id, auto: true, view, locale }).catch(() => ({}));
    if (matched && !dead() && !player) await draw();
    await names();
  }
  /* 各集的标题在后面补，补到了才重画；正开着播放器就等它关了再说 */
  async function names() { const { changed } = await api('video_titles', { id, view, locale }).catch(() => ({})); if (changed && !dead() && !player) { await draw(); onChanged(); } }
  function play(episode, fromStart = false) { if (player) return; player = openPlayer({ api, invoke, locale, toast, id, episode, fromStart, onClose: () => { player = null; if (!signal.aborted) { void draw().catch(() => {}); onChanged(); } } }); }

  /* 一个输入框的小弹窗；save 返回要接着画的事 */
  function ask(title, value, save, hint = '') {
    const dialog = dialogOf(title, `<label><input name="value" value="${esc(value)}" placeholder="${esc(hint)}" autocomplete="off" spellcheck="false" aria-label="${esc(title)}" required></label>`, `<button type="button" class="mg-btn" data-cancel>${esc(w.cancel)}</button><button class="mg-btn-primary">${esc(w.save)}</button>`, esc);
    dialog.querySelector('input').select();
    dialog.querySelector('form').addEventListener('submit', async event => { event.preventDefault(); const submit = dialog.querySelector('.mg-btn-primary'); submit.disabled = true; try { await save(dialog.querySelector('input').value); dialog.close(); await draw(); onChanged(); } catch (error) { dialog.querySelector('.vh-error').textContent = videoError(error, locale); submit.disabled = false; } });
  }
  const choose = (title, rows, take) => {
    const dialog = dialogOf(title, `<div class="vh-choices">${rows}</div>`, `<button type="button" class="mg-btn" data-cancel>${esc(w.cancel)}</button>`, esc);
    dialog.addEventListener('click', async event => { const row = event.target.closest('[data-choice]'); if (!row || row.disabled) return; row.disabled = true; try { await take(row.dataset.choice, dialog); dialog.close(); } catch (error) { dialog.querySelector('.vh-error').textContent = videoError(error, locale); row.disabled = false; } });
    return dialog;
  };
  /* 自己认不准的：列出查到的几部让用户点 */
  function find() {
    const dialog = choose(w.find, '', async subject => { await api('video_match', { id, subject: Number(subject), locale }); toast(w.found); await draw(); onChanged(); void names().catch(() => {}); });
    dialog.querySelector('.vh-choices').insertAdjacentHTML('beforebegin', `<label><input name="value" type="search" value="${esc(data.work.original || data.work.title)}" placeholder="${esc(w.findHint)}" autocomplete="off" spellcheck="false" aria-label="${esc(w.findHint)}"></label>`);
    dialog.querySelector('footer').insertAdjacentHTML('beforeend', `<button class="mg-btn-primary">${esc(w.search)}</button>`);
    const form = dialog.querySelector('form'), list = dialog.querySelector('.vh-choices'), error = dialog.querySelector('.vh-error');
    form.addEventListener('submit', async event => {
      event.preventDefault(); error.textContent = ''; list.innerHTML = `<p>${esc(w.loading)}</p>`;
      try { const { options } = await api('video_lookup', { id, query: form.value.value, view }); list.innerHTML = options.length ? options.map(one => `<button type="button" data-choice="${one.id}"><b>${esc(one.nameCn || one.name)}</b><small>${esc([one.year, one.nameCn && one.nameCn !== one.name ? one.name : ''].filter(Boolean).join(' · '))}</small></button>`).join('') : `<p>${esc(w.noResults)}</p>`; }
      catch (failure) { list.replaceChildren(); if (failure?.message !== 'VIDEO_CANCELLED') error.textContent = videoError(failure, locale); }
    });
    form.requestSubmit();
  }
  async function join() {
    const others = (await api('video_shelf')).works.filter(one => one.id !== id && ['link', 'local'].includes(one.source));
    if (!others.length) return toast(w.noResults);
    choose(w.joinTo, others.map(one => `<button type="button" data-choice="${esc(one.id)}"><b>${esc(one.title)}</b><small>${esc(w.episodeCount(one.episodes))}</small></button>`).join(''), async into => { await api('video_join', { id, into, ...(data.episodes.length === 1 && Number.isFinite(data.episodes[0].number) ? { number: data.episodes[0].number } : {}) }); toast(w.joined); onChanged(); openWork(into); });
  }
  async function season(next, picker) {
    if (next === data.work.season) return;
    picker.toggleAttribute('data-busy', true);
    try { const added = await api('video_add', { connection: data.work.origin, id: next, view, locale }); if (!dead()) openWork(added.id); }
    catch (error) {
      picker.removeAttribute('data-busy'); if (picker.matches('select')) picker.value = data.work.season;
      if (error?.message === 'VIDEO_SERVER_AUTH') connectServer({ api, locale, esc }, { replace: data.work.origin, onDone: () => void season(next, picker) }); else oops(error);
    }
  }
  const acts = {
    play: () => play(''), restart: () => play(data.resume.episode, true),
    all: () => { expanded = !expanded; return draw(); },
    keep: async () => { await api('video_keep', { id }); toast(w.added); await draw(); onChanged(); },
    rename: () => ask(w.rename, data.work.title, title => api('video_rename', { id, title })),
    form: () => choose(w.form, FORMS.map(form => `<button type="button" data-choice="${form}" aria-pressed="${form === data.work.form}"><b>${esc(w.forms[form])}</b></button>`).join(''), async form => { await api('video_form', { id, form }); await draw(); onChanged(); }),
    find, join,
    relink: () => ask(w.newLink, '', url => openLink({ api, locale, esc }, { id, url, ...(data.episodes.length > 1 ? { episode: data.resume.episode } : {}) }), w.paste),
    relocate: async () => { if (await relocate({ api, invoke, locale, toast }, id, data.episodes.length > 1)) { toast(w.relocated); await draw(); } },
    remove: async () => { await api('video_remove', { id }); toast(w.removed); onRemoved(); }
  };
  box.addEventListener('click', event => {
    const { episode } = event.target.closest('[data-episode]')?.dataset || {}, pick = event.target.closest('button[data-season]'), next = event.target.closest('[data-vd-tab]')?.dataset.vdTab, act = event.target.closest('[data-act]')?.dataset.act;
    if (episode) play(episode); else if (pick) void season(pick.dataset.season, pick.parentElement); else if (next) void showTab(next); else if (acts[act]) void Promise.resolve().then(acts[act]).catch(oops);
  }, { signal });
  box.addEventListener('change', event => { if (event.target.matches('select.vd-seasons')) void season(event.target.value, event.target); }, { signal });
  try { await draw(); void learn(); } catch (error) { if (!signal.aborted) box.textContent = videoError(error, locale); }
  return () => { life.abort(); unbind?.(); near?.disconnect(); stopRecords(); void api('video_cancel', { of: view }).catch(() => {}); void player?.close(); };
}
