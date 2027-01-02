// SPDX-License-Identifier: GPL-3.0-or-later
/* 库的影视分区（library-manage.js 画版式，这里给影视自己的几块）：
   「最近」那一排第一张是封面和上次停下的那一帧，带当时那句原文和译文，旁边是推荐；往下一排切种类和语言、打开视频；
   再往下是库原来的作品墙，最后是公开榜单（作品榜里有影视的榜才有）。
   推荐每一部都写着依据（services/video/recommend.cjs），只问片名和条目编号；没看过片子时大卡就是推荐的第一部。 */
import { videoWords, clock } from './video-i18n.js';
import { languageName } from './learning-language.js';
import { place, watchPlay, dialogOf } from './video-page.js';
import { metaLine } from './meta-line.js';

export const VIDEO_FORMS = ['anime', 'jdrama', 'usdrama', 'film'];
/* 一部片子是哪一类：电影先认（动画电影也算电影）；真人剧按语言分日剧、美剧，别的语言只在「全部」里 */
export const formOf = video => video.form === 'film' || video.film ? 'film' : video.form === 'anime' ? 'anime' : video.form === 'series' ? { ja: 'jdrama', en: 'usdrama' }[video.language] || '' : '';
export const passesVideo = (item, { form = 'all', language = '' } = {}) => (form === 'all' || formOf(item.video) === form) && (!language || item.video.language === language);
const SPEAKS = { jdrama: 'ja', usdrama: 'en', anime: 'ja' };
const BOARDS = { anime: 'anime', jdrama: 'jdrama', usdrama: 'usdrama', film: 'film' };
const BATCH = 6, CHART = 12;

const WORDS = {
  zh: {
    forms: { all: '全部', anime: '番剧', jdrama: '日剧', usdrama: '美剧', film: '电影' }, kinds: '种类', languages: '语言', halfway: '看到一半', recommend: '推荐', another: '换一批', about: '看介绍', charts: '榜单', source: '来源',
    also: title => `看过「${title}」的人也爱看`, writer: title => `和「${title}」同一位编剧`, director: title => `和「${title}」同一位导演`, people: title => `和「${title}」同一班人`, score: (score, votes) => `${votes} 人打了 ${score} 分`, rated: score => `AniList 平均 ${score} 分`,
    length: n => `每集 ${n} 分钟`, whole: n => `${n} 分钟`, page: site => `去 ${site} 看`, none: '没有更多了'
  },
  en: {
    forms: { all: 'All', anime: 'Anime', jdrama: 'Japanese drama', usdrama: 'US series', film: 'Films' }, kinds: 'Kind', languages: 'Language', halfway: 'Halfway through', recommend: 'For you', another: 'Show others', about: 'About it', charts: 'Charts', source: 'Source',
    also: title => `People who watched ${title} like it too`, writer: title => `Same writer as ${title}`, director: title => `Same director as ${title}`, people: title => `From people behind ${title}`, score: (score, votes) => `${score} from ${votes} people`, rated: score => `${score} on AniList`,
    length: n => `${n} min each`, whole: n => `${n} min`, page: site => `Open on ${site}`, none: 'That is all for now'
  },
  ja: {
    forms: { all: 'すべて', anime: 'アニメ', jdrama: '日本ドラマ', usdrama: '海外ドラマ', film: '映画' }, kinds: '種類', languages: '言語', halfway: '見ている途中', recommend: 'おすすめ', another: '別の作品', about: '紹介を見る', charts: 'ランキング', source: '出典',
    also: title => `「${title}」を見た人も好きな作品`, writer: title => `「${title}」と同じ脚本家`, director: title => `「${title}」と同じ監督`, people: title => `「${title}」のスタッフの作品`, score: (score, votes) => `${votes} 人の評価で ${score} 点`, rated: score => `AniList の平均 ${score} 点`,
    length: n => `1 話 ${n} 分`, whole: n => `${n} 分`, page: site => `${site} で見る`, none: 'いまはここまでです'
  }
};
export const videoLibraryWords = locale => WORDS[locale] || WORDS.zh;
const SITES = { al: 'AniList', bgm: 'Bangumi' };
const learning = () => { try { return localStorage.getItem('megulit-learning-language') || 'ja'; } catch { return 'ja'; } };
/* 这条理由怎么说；依据都是服务给的（看过哪一部、同一位编剧、多少人打了几分） */
export function reasonText(reason, locale) {
  const w = videoLibraryWords(locale);
  if (['also', 'writer', 'director', 'people'].includes(reason?.kind)) return w[reason.kind](reason.title);
  if (reason?.kind === 'score') return reason.votes ? w.score(reason.score.toFixed(1), Number(reason.votes).toLocaleString(locale)) : w.rated(reason.score.toFixed(1));
  return '';
}

/* env 是库的环境（library-manage.js），prefs.video 是选着的种类和语言 */
export function createVideoSection({ env, prefs, remember, redraw }) {
  /* 推荐和榜单按「种类 + 语言」各留一份，切来切去不重新问 */
  const recommended = new Map(), charts = new Map(), pictures = new Map(), asked = new Set(), chosen = {};
  let round = 0, known = '', boards = true, root = null;
  const words = () => videoLibraryWords(env.locale());
  const key = () => [prefs.video.form, prefs.video.language, env.locale()].join('|');
  const halfway = item => !!item.video && item.video.started && (item.video.left > 0 || item.video.episodes > 1 && item.progress < 1);
  const title = one => one.names?.[env.locale()] || one.title;
  const list = () => recommended.get(key())?.items || [];
  const batch = skip => { const all = list().slice(skip), pages = Math.max(1, Math.ceil(all.length / BATCH)), at = round % pages; return all.slice(at * BATCH, at * BATCH + BATCH); };
  const poster = one => pictures.get(one.id) ? `<img src="${env.esc(pictures.get(one.id))}" alt="" decoding="async" draggable="false">` : `<span class="lm-ph" data-kind="video" data-tone="0"><b>${env.esc(title(one))}</b></span>`;
  const number = one => Number.isFinite(one.number) ? videoWords(env.locale()).episodeNumber(one.number) : one.episodes > 1 ? one.episodeTitle : '';

  /* 上次停下的那一帧：原文和译文是停下时屏幕上那句，那一刻没有字幕就不写 */
  function watchedHero(item, ui) {
    const { esc, opener, picture, svg, icons, names } = ui, one = item.video, w = videoWords(env.locale()), total = one.seconds + one.left;
    const line = one.still && one.line ? `<span class="lm-hero-line"><b lang="${esc(one.language || 'ja')}">${esc(one.line)}</b>${one.meaning ? `<small>${esc(one.meaning)}</small>` : ''}</span>` : '';
    return `<div class="lm-hero is-book is-video${one.still ? ' has-still' : ''}"><button type="button" class="lm-recent is-featured is-book" ${opener(item)} aria-label="${esc(item.title)}">`
      + (one.still ? `<span class="lm-hero-frame" aria-hidden="true"><img src="${esc(one.still)}" alt="" draggable="false">${line}</span>` : '') + `<span class="lm-cover" data-initial="">${picture(item)}</span>`
      + `<span class="lm-recent-body"><strong>${esc(item.title)}</strong><span class="lm-hero-at">${metaLine([number(one), one.left ? w.left(clock(one.left)) : ''], esc)}</span>${total ? `<span class="lm-meter" aria-hidden="true"><i style="width:${Math.round(one.seconds / total * 100)}%"></i></span>` : ''}</span></button>`
      + `<span class="lm-hero-acts"><button type="button" class="mg-btn-primary lm-hero-btn" data-watch="${esc(one.id)}">${svg(icons.play, 16)}<span>${esc(names.continueWatching)}</span></button><button type="button" class="mg-btn lm-hero-btn" ${opener(item)}>${esc(names.heroDetails)}</button></span></div>`;
  }
  const facts = one => { const w = words(), v = videoWords(env.locale()); return [one.year || '', one.episodes > 1 ? v.episodeCount(one.episodes) : '', one.minutes ? one.episodes > 1 ? w.length(one.minutes) : w.whole(one.minutes) : ''].filter(Boolean); };
  function recommendedHero(one, { esc, svg, icons }) {
    return `<div class="lm-hero is-book is-video"><button type="button" class="lm-recent is-featured is-book" data-recommend="${esc(one.id)}" aria-label="${esc(title(one))}"><span class="lm-cover" data-poster-of="${esc(one.id)}">${poster(one)}</span>`
      + `<span class="lm-recent-body"><strong>${esc(title(one))}</strong><small class="lm-hero-why">${esc(reasonText(one.reason, env.locale()))}</small><span class="lm-hero-at">${metaLine(facts(one), esc)}</span></span></button>`
      + `<span class="lm-hero-acts"><button type="button" class="mg-btn-primary lm-hero-btn" data-recommend="${esc(one.id)}">${esc(words().about)}</button></span></div>`;
  }
  const card = (one, at, { esc }) => `<div class="lm-shelf-item"><span class="lm-bucket" aria-hidden="true">${at ? '' : esc(words().recommend)}</span><button type="button" class="lm-recent is-recommended" data-recommend="${esc(one.id)}" aria-label="${esc(title(one) + ' ' + reasonText(one.reason, env.locale()))}"><span class="lm-cover" data-poster-of="${esc(one.id)}">${poster(one)}</span><span class="lm-recommend"><b>${esc(title(one))}</b><small>${esc(reasonText(one.reason, env.locale()))}</small></span></button></div>`;

  /* recent：最近看的在前。最近那部做大卡，其余的在下面的墙里；大卡旁边直接是推荐 */
  function shelfHTML(recent, ui) {
    const { esc, svg, icons, names } = ui, now = recent[0], all = list(), lead = now ? null : all[0], cards = batch(lead ? 1 : 0);
    const hero = now ? watchedHero(now, ui) : lead ? recommendedHero(lead, ui) : '';
    if (!hero && !cards.length) return '';
    const w = words();
    return `<section class="lm-shelf is-video" aria-label="${esc(now ? names.shelf : w.recommend)}"><header class="lm-row-head lm-shelf-head"><h2>${esc(now ? names.shelf : w.recommend)}</h2><span class="lm-shelf-nav">`
      + (all.length - (lead ? 1 : 0) > BATCH ? `<button type="button" class="mg-btn lm-another" data-recommend-next>${esc(w.another)}</button>` : '')
      + `<button type="button" class="lm-icon mg-btn-icon" data-shelf="-1" aria-label="${esc(names.shelfPrev)}" title="${esc(names.shelfPrev)}">${svg(icons.left)}</button><button type="button" class="lm-icon mg-btn-icon" data-shelf="1" aria-label="${esc(names.shelfNext)}" title="${esc(names.shelfNext)}">${svg(icons.right)}</button></span></header>`
      + `<div class="lm-shelf-row">${hero ? `<div class="lm-shelf-item is-featured"><span class="lm-bucket" aria-hidden="true">${esc(ui.when)}</span>${hero}</div>` : ''}${cards.map((one, at) => card(one, lead ? at + 1 : at, ui)).join('')}</div></section>`;
  }
  /* 一部片子都没有时，作品墙的位置接着放后面的推荐 */
  function moreHTML({ esc }) {
    const all = list().slice(1), pages = Math.max(1, Math.ceil(all.length / BATCH)), from = (round % pages + 1) * BATCH, rest = [...all.slice(from), ...all.slice(0, from - BATCH)].slice(0, 2 * (BATCH + 2));
    return rest.length ? `<div class="lm-grid lm-more">${rest.map(one => `<div class="lm-card"><button type="button" class="lm-card-hit" data-recommend="${esc(one.id)}"><span class="lm-cover" data-poster-of="${esc(one.id)}">${poster(one)}</span><span class="lm-title">${esc(title(one))}</span><span class="lm-meta">${esc(reasonText(one.reason, env.locale()))}</span></button></div>`).join('')}</div>` : '';
  }
  /* 种类和语言；右边是贴链接、打开文件、加来源（video-page.js 的那一块，画进 .vh-slot） */
  function barHTML({ esc, locale, items }) {
    const w = words(), { form, language } = prefs.video;
    const languages = [...new Set([learning(), ...items.map(one => one.video.language), ...(language ? [language] : [])])].filter(code => ['ja', 'en', 'ko', 'zh', 'fr', 'de', 'es'].includes(code));
    return `<div class="lm-video-bar"><span class="mg-seg" role="radiogroup" aria-label="${esc(w.kinds)}">${['all', ...VIDEO_FORMS].map(one => `<button type="button" role="radio" data-video-form="${one}" aria-checked="${form === one}">${esc(w.forms[one])}</button>`).join('')}</span>`
      + (languages.length > 1 ? `<span class="mg-seg lm-video-languages" role="group" aria-label="${esc(w.languages)}">${languages.map(one => `<button type="button" data-video-language="${one}" aria-pressed="${language === one}">${esc(languageName(one, locale))}</button>`).join('')}</span>` : '')
      + '<div class="vh-slot"></div></div>';
  }
  const boardOf = () => BOARDS[prefs.video.form] || (prefs.video.language === 'en' || !prefs.video.language && learning() === 'en' ? 'usdrama' : 'anime');
  const chartKey = () => boardOf() + '|' + (chosen[boardOf()] || '');
  function chartsHTML() {
    const data = charts.get(chartKey()), { esc } = env, w = words();
    if (!data?.items?.length) return '';
    const name = one => env.locale() === 'zh' && one.zh || one.title;
    const sources = (data.sources || []).filter(Boolean);
    return `<section class="lm-charts" aria-label="${esc(w.charts)}"><header class="lm-row-head"><h2>${esc(w.charts)}</h2>${sources.length > 1 ? `<span class="mg-seg" role="radiogroup" aria-label="${esc(w.source)}">${sources.map(one => `<button type="button" role="radio" data-chart-source="${esc(one.id)}" aria-checked="${one.id === data.source}">${esc(one.name)}</button>`).join('')}</span>` : ''}</header>`
      + `<div class="lm-chart-row">${data.items.slice(0, CHART).map((one, at) => `<div class="lm-card"><button type="button" class="lm-card-hit" ${one.mine?.kind === 'video' ? `data-open-book="${esc('video:' + one.mine.id)}"` : `data-chart-open="${esc(one.url || '')}"`} aria-label="${esc((one.rank || at + 1) + ' ' + name(one))}"><span class="lm-cover">${one.cover ? `<img src="${esc(one.cover)}" alt="" loading="lazy" decoding="async" draggable="false">` : `<span class="lm-ph" data-kind="video" data-tone="0"><b>${esc(name(one))}</b></span>`}</span><span class="lm-title"><i class="lm-rank">${one.rank || at + 1}</i>${esc(name(one))}</span>${one.score ? `<span class="lm-meta">${esc(Number(one.score).toFixed(1))}</span>` : ''}</button></div>`).join('')}</div></section>`;
  }

  async function askRecommend(items) {
    const at = key(), seen = JSON.stringify(items.map(one => [one.id, one.progress > 0])), held = recommended.get(at);
    if (seen !== known) { known = seen; for (const [name, one] of recommended) recommended.set(name, { ...one, old: true }); }
    if (held?.busy || held?.items && !recommended.get(at).old) return;
    recommended.set(at, { ...held, busy: true });
    const { form, language } = prefs.video;
    const data = await env.api('video_recommend', { form, language: language || SPEAKS[form] || '', learning: learning(), locale: env.locale() }).catch(() => null);
    const next = data?.items || held?.items || [];
    recommended.set(at, { items: next });
    if (at === key() && JSON.stringify(next) !== JSON.stringify(held?.items || [])) redraw();
  }
  async function askCharts() {
    const board = boardOf(), at = chartKey();
    if (!boards || charts.has(at)) return;
    charts.set(at, null);
    const data = await env.api('charts_view', { board, source: chosen[board] || '' }).catch(() => null);
    /* 这一版的作品榜还没有影视的榜：问了别的榜会退回 Galgame 榜，不显示，也不再问 */
    if (data && data.board !== board) { boards = false; return; }
    if (!data?.items?.length) { charts.delete(at); return; }
    charts.set(at, data);
    if (at === chartKey()) redraw();
  }
  /* 海报和中文名排着队问，同时最多三个：一次全发出去，正好开始放片的话，字幕的注音和译文要排在它们后面等十几秒。放着片子时先停下。
     run 问一个；离开这一页、轮不到的交给 skip */
  const LANES = 3, waiting = [];
  let lanes = 0;
  function inTurn(ids, run, skip) { return Promise.all(ids.map(id => new Promise(done => { waiting.push({ id, run, skip, done }); void lane(); }))); }
  async function lane() {
    if (lanes >= LANES) return;
    lanes += 1;
    while (waiting.length) {
      if (root && document.querySelector('body > .vp')) { await new Promise(done => setTimeout(done, 500)); continue; }
      const one = waiting.shift();
      if (root) await one.run(one.id).catch(() => {}); else one.skip(one.id);
      one.done();
    }
    lanes -= 1;
  }
  /* 海报一张张补上，不重画整页 */
  async function askPictures() {
    const wanted = [...new Set([...(root?.querySelectorAll('[data-poster-of]') || [])].map(node => node.dataset.posterOf))].filter(id => !pictures.has(id));
    for (const id of wanted) pictures.set(id, '');
    await inTurn(wanted, async id => {
      const data = (await env.api('video_recommend', { operation: 'picture', id }).catch(() => null))?.data || '';
      if (!data) { pictures.delete(id); return; }
      pictures.set(id, data);
      for (const node of root?.querySelectorAll(`[data-poster-of="${CSS.escape(id)}"]`) || []) { const img = new Image(); img.alt = ''; img.draggable = false; img.src = data; node.replaceChildren(img); }
    }, id => pictures.delete(id));
  }
  /* 第一次见到的动画先显示原名，中文名对上了再换一次（服务记着，下次直接有） */
  async function askNames() {
    if (env.locale() !== 'zh') return;
    const at = key(), ids = [...new Set([...(root?.querySelectorAll('[data-recommend]') || [])].map(node => node.dataset.recommend))].filter(id => id.startsWith('al:') && !asked.has(id) && !list().find(one => one.id === id)?.names?.zh);
    if (!ids.length) return;
    ids.forEach(id => asked.add(id));
    /* 一部一部问，先对上的先换；没问到的下次进来再问 */
    const found = {};
    await inTurn(ids, async id => { try { Object.assign(found, (await env.api('video_recommend', { operation: 'names', ids: [id] }))?.names); } catch { asked.delete(id); } }, id => asked.delete(id));
    for (const held of recommended.values()) for (const one of held.items || []) if (found[one.id]) one.names = { ...one.names, zh: found[one.id] };
    if (at === key() && Object.keys(found).length) redraw();
  }
  /* 介绍：海报、简介、依据。没有播放链接，只给资料页 */
  async function about(id) {
    const one = list().find(item => item.id === id);
    if (!one) return;
    const { esc } = env, locale = env.locale(), w = words(), v = videoWords(locale), site = SITES[id.split(':')[0]];
    const dialog = dialogOf(title(one), `<div class="lm-about"><span class="lm-cover" data-poster-of="${esc(id)}">${poster(one)}</span><div>${title(one) !== one.title ? `<p lang="${esc(one.language || '')}">${esc(one.title)}</p>` : ''}<p class="lm-hero-at">${metaLine(facts(one), esc)}</p><p>${esc(reasonText(one.reason, locale))}</p><p class="lm-about-text" role="status">${esc(v.loading)}</p></div></div>`,
      `<button type="button" class="mg-btn" data-cancel>${esc(v.close)}</button>${site ? `<button class="mg-btn-primary">${esc(w.page(site))}</button>` : ''}`, esc);
    dialog.classList.add('is-about');
    dialog.querySelector('form').addEventListener('submit', event => { event.preventDefault(); void env.api('open_source', { url: one.url }).catch(() => {}); });
    const data = await env.api('video_recommend', { operation: 'about', id, title: one.title, locale }).catch(() => null);
    if (dialog.isConnected) dialog.querySelector('.lm-about-text').textContent = data?.summary || '';
  }

  return {
    words, halfway, shelfHTML, moreHTML, barHTML, chartsHTML,
    mount(main, { items }) {
      root = main;
      const stop = place(main.querySelector('.vh-slot'), items, { ...env.watch(), compact: true });
      void askRecommend(items); void askCharts(); void askPictures(); void askNames();
      return () => { if (root === main) root = null; stop(); };
    },
    /* 这一块自己的按钮；认了就返回 true */
    press(button, data) {
      if (data.watch) { watchPlay(data.watch); return true; }
      if (data.recommend) { void about(data.recommend); return true; }
      if ('recommendNext' in data) { round += 1; redraw(); return true; }
      if (data.videoForm) { const form = data.videoForm; prefs.video = { form, language: prefs.video.language && SPEAKS[form] && SPEAKS[form] !== prefs.video.language ? '' : prefs.video.language }; round = 0; remember(); redraw(); return true; }
      if (data.videoLanguage) { const language = prefs.video.language === data.videoLanguage ? '' : data.videoLanguage, speaks = SPEAKS[prefs.video.form]; prefs.video = { form: language && speaks && speaks !== language ? 'all' : prefs.video.form, language }; round = 0; remember(); redraw(); return true; }
      if (data.chartSource) { chosen[boardOf()] = data.chartSource; void askCharts(); redraw(); return true; }
      if ('chartOpen' in data) { if (data.chartOpen) void env.api('charts_open', { url: data.chartOpen }).catch(() => {}); return true; }
      return false;
    }
  };
}
