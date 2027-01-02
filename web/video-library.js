// SPDX-License-Identifier: GPL-3.0-or-later
/* 库的影视分区（library-manage.js 画版式，这里给影视自己的几块）：
   最上面一行切种类和语言、打开视频。第一屏三块：左边看到一半的几部，中间是选中那部上次停下的那一帧，带当时那句原文和译文，
   右边是口碑榜（作品榜里有影视的榜才有，没有就放推荐）。点左边哪部，中间就换哪部。往下是库原来的作品墙，最后是推荐。
   看到一半的不够四部，左边接着放刚加进来的；一部片子都没有，左边和中间都是推荐。
   推荐每一部都写着依据（services/video/recommend.cjs），只问片名和条目编号。 */
import { videoWords, clock } from './video-i18n.js';
import { languageName } from './learning-language.js';
import { place, watchPlay, dialogOf } from './video-page.js';
import { metaLine } from './meta-line.js';
import { exAttr } from './example-ruby.js';

export const VIDEO_FORMS = ['anime', 'jdrama', 'usdrama', 'film'];
/* 一部片子是哪一类：电影先认（动画电影也算电影）；真人剧按语言分日剧、美剧，别的语言只在「全部」里 */
export const formOf = video => video.form === 'film' || video.film ? 'film' : video.form === 'anime' ? 'anime' : video.form === 'series' ? { ja: 'jdrama', en: 'usdrama' }[video.language] || '' : '';
export const passesVideo = (item, { form = 'all', language = '' } = {}) => (form === 'all' || formOf(item.video) === form) && (!language || item.video.language === language);
const SPEAKS = { jdrama: 'ja', usdrama: 'en', anime: 'ja' };
const BOARDS = { anime: 'anime', jdrama: 'jdrama', usdrama: 'usdrama', film: 'film' };
/* 左边一屏四行，右边榜单五行；推荐墙最多这么多部，按列数收成整行 */
const ROWS = 4, CHART = 5, NEXT = 16;

const WORDS = {
  zh: {
    forms: { all: '全部', anime: '番剧', jdrama: '日剧', usdrama: '美剧', film: '电影' }, kinds: '种类', languages: '语言', halfway: '看到一半', added: '刚加进来的', fresh: '还没看', recommend: '推荐', next: '接下来看点什么', another: '换一批', about: '看介绍', start: '开始看', charts: '口碑最好的', source: '来源', lately: site => `${site} 近一年`,
    also: title => `看过「${title}」的人也爱看`, writer: title => `和「${title}」同一位编剧`, director: title => `和「${title}」同一位导演`, people: title => `和「${title}」同一班人`, score: (score, votes) => `${votes} 人打了 ${score} 分`, rated: score => `AniList 平均 ${score} 分`,
    length: n => `每集 ${n} 分钟`, whole: n => `${n} 分钟`, page: site => `去 ${site} 看`, none: '没有更多了'
  },
  en: {
    forms: { all: 'All', anime: 'Anime', jdrama: 'Japanese drama', usdrama: 'US series', film: 'Films' }, kinds: 'Kind', languages: 'Language', halfway: 'Halfway through', added: 'Just added', fresh: 'Not started', recommend: 'For you', next: 'What to watch next', another: 'Show others', about: 'About it', start: 'Watch', charts: 'Best rated', source: 'Source', lately: site => `${site}, past year`,
    also: title => `People who watched ${title} like it too`, writer: title => `Same writer as ${title}`, director: title => `Same director as ${title}`, people: title => `From people behind ${title}`, score: (score, votes) => `${score} from ${votes} people`, rated: score => `${score} on AniList`,
    length: n => `${n} min each`, whole: n => `${n} min`, page: site => `Open on ${site}`, none: 'That is all for now'
  },
  ja: {
    forms: { all: 'すべて', anime: 'アニメ', jdrama: '日本ドラマ', usdrama: '海外ドラマ', film: '映画' }, kinds: '種類', languages: '言語', halfway: '見ている途中', added: '追加したばかり', fresh: 'まだ見ていない', recommend: 'おすすめ', next: '次に見るなら', another: '別の作品', about: '紹介を見る', start: '見始める', charts: '評価の高い作品', source: '出典', lately: site => `${site} この1年`,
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
  /* 中间放着哪一部：点左边换。又看了别的，就回到最近看的那部 */
  let picked = '', latest = '', stage = null, scrolled = 0;
  const summaries = new Map();
  const words = () => videoLibraryWords(env.locale());
  const key = () => [prefs.video.form, prefs.video.language, env.locale()].join('|');
  const halfway = item => !!item.video && item.video.started && (item.video.left > 0 || item.video.episodes > 1 && item.progress < 1);
  const title = one => one.names?.[env.locale()] || one.title;
  const list = () => recommended.get(key())?.items || [];
  const poster = one => pictures.get(one.id) ? `<img src="${env.esc(pictures.get(one.id))}" alt="" decoding="async" draggable="false">` : `<span class="lm-ph" data-kind="video" data-tone="0"><b>${env.esc(title(one))}</b></span>`;
  const number = one => Number.isFinite(one.number) ? videoWords(env.locale()).episodeNumber(one.number) : one.episodes > 1 ? one.episodeTitle : '';

  const facts = one => { const w = words(), v = videoWords(env.locale()); return [one.year || '', one.episodes > 1 ? v.episodeCount(one.episodes) : '', one.minutes ? one.episodes > 1 ? w.length(one.minutes) : w.whole(one.minutes) : ''].filter(Boolean); };

  /* ── 第一屏 ── */
  /* 左边一列按顺序放：看到一半的全在（多了自己滚）；不到四部接着放刚加进来的；片子太少再接推荐 */
  function plan(items) {
    const recent = items.filter(one => one.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt), half = recent.filter(halfway);
    const added = items.filter(one => !one.video.started).sort((a, b) => b.video.addedAt - a.video.addedAt), recs = list();
    const first = half[0] || recent[0] || added[0] || null, groups = [];
    /* 每多一个小标题，少放一行 */
    let room = ROWS;
    const put = (name, all, key) => { const take = key === 'halfway' ? all : all.slice(0, room - (groups.length ? 1 : 0)); if (take.length) { room -= take.length + (groups.length ? 1 : 0); groups.push({ name, key, all: take }); } };
    put(words().halfway, half, 'halfway');
    if (first && !half.length && recent.length) put(words().halfway, [first], 'halfway');
    if (room > 1) put(words().added, added, 'added');
    if (room > 1) put(words().recommend, recs, 'recommend');
    if (first && latest !== first.video.id) { latest = first.video.id; picked = ''; }
    const shown = groups.filter(one => one.key !== 'recommend').flatMap(one => one.all), now = shown.find(one => one.video.id === picked) || first;
    return { groups, now, lead: now ? null : recs.find(one => one.id === picked) || recs[0] || null, used: groups.filter(one => one.key === 'recommend').flatMap(one => one.all) };
  }
  const still = (src, alt) => `<img src="${env.esc(src)}" alt="${alt}" decoding="async" draggable="false">`;
  const meter = one => { const total = one.seconds + one.left; return `<span class="lm-meter" aria-hidden="true"><i style="width:${one.left && total ? Math.round(one.seconds / total * 100) : 0}%"></i></span>`; };
  const where = one => { const w = videoWords(env.locale()); return [number(one) || (formOf(one) ? words().forms[formOf(one)] : ''), one.left ? w.left(clock(one.left)) : one.started ? '' : words().fresh]; };
  function row(item, { esc, cover }, now) {
    const one = item.video, src = one.still || cover(item.id);
    return `<li><button type="button" class="lm-pick-show" data-stage="${esc(one.id)}" aria-pressed="${item === now}"><span class="lm-cover${one.still ? '' : ' is-poster'}">${src ? still(src, '') : `<span class="lm-ph" data-kind="video" data-tone="0"><b>${esc(item.title)}</b></span>`}</span><span class="lm-pick-body"><b>${esc(item.title)}</b><small>${metaLine(where(one), esc)}</small>${one.left ? meter(one) : ''}</span></button></li>`;
  }
  const recommendRow = (one, lead) => { const { esc } = env; return `<li><button type="button" class="lm-pick-show is-recommended" ${lead ? `data-stage-recommend="${esc(one.id)}" aria-pressed="${one === lead}"` : `data-recommend="${esc(one.id)}"`}><span class="lm-cover is-poster" data-poster-of="${esc(one.id)}">${poster(one)}</span><span class="lm-pick-body"><b>${esc(title(one))}</b><small>${esc(reasonText(one.reason, env.locale()))}</small></span></button></li>`; };
  /* 中间：有停帧就是那一帧，点画面就接着看；没有就是整张封面加简介，不拿封面放大当背景 */
  function nowHTML(item, { esc, opener, cover, svg, icons, names }) {
    const one = item.video, art = cover(item.id);
    const line = one.line ? `<span class="lm-stage-line"><b lang="${esc(one.language || 'ja')}"${/^ja/.test(one.language || 'ja') ? exAttr(one.line, null, esc) : ''}>${esc(one.line)}</b>${one.meaning ? `<small>${esc(one.meaning)}</small>` : ''}</span>` : '';
    const watch = one.started ? names.continueWatching : words().start;
    const frame = one.still ? `<button type="button" class="lm-stage-frame" data-watch="${esc(one.id)}" aria-label="${esc(watch + ' ' + item.title)}">${still(one.still, '')}${line}</button>`
      : `<div class="lm-stage-frame is-sheet"><span class="lm-cover">${art ? still(art, '') : `<span class="lm-ph" data-kind="video" data-tone="0"><b>${esc(item.title)}</b></span>`}</span>${sheet({ id: 'work:' + one.id, original: one.original !== item.title ? one.original : '', language: one.language, facts: [one.form || one.film ? words().forms[formOf(one)] : '', String(one.year || '').slice(0, 4), one.episodes > 1 ? videoWords(env.locale()).episodeCount(one.episodes) : ''] })}</div>`;
    return frame + meter(one) + `<div class="lm-stage-foot"><span><strong>${esc(item.title)}</strong><small>${metaLine(where(one), esc)}</small></span><span class="lm-stage-acts"><button type="button" class="mg-btn lm-hero-btn" ${opener(item)}>${esc(names.heroDetails)}</button><button type="button" class="mg-btn-primary lm-hero-btn" data-watch="${esc(one.id)}">${svg(icons.play, 16)}<span>${esc(watch)}</span></button></span></div>`;
  }
  const sheet = ({ id, original, language, facts: list }) => { const { esc } = env; return `<span class="lm-stage-sheet">${original ? `<b lang="${esc(language || '')}">${esc(original)}</b>` : ''}<small>${metaLine(list, esc)}</small><span data-summary="${esc(id)}">${esc(summaries.get(id) || '')}</span></span>`; };
  function leadHTML(one, { esc }) {
    return `<div class="lm-stage-frame is-sheet"><span class="lm-cover" data-poster-of="${esc(one.id)}">${poster(one)}</span>${sheet({ id: one.id, original: title(one) !== one.title ? one.title : '', language: one.language, facts: facts(one) })}</div><span class="lm-meter" aria-hidden="true"></span>`
      + `<div class="lm-stage-foot"><span><strong>${esc(title(one))}</strong><small>${esc(reasonText(one.reason, env.locale()))}</small></span><span class="lm-stage-acts"><button type="button" class="mg-btn-primary lm-hero-btn" data-recommend="${esc(one.id)}">${esc(words().about)}</button></span></div>`;
  }
  /* items 是这个种类和语言下的片子 */
  function stageHTML(items, ui) {
    const { esc } = ui, { groups, now, lead, used } = plan(items);
    stage = { items, ui, used };
    if (!now && !lead) return '';
    const side = topHTML(used);
    return `<div class="lm-stage-wrap"><div class="lm-stage${side ? '' : ' no-top'}"><div class="lm-stage-list">${groups.map(one => `<h2>${esc(one.name)}</h2><ul role="list">${one.all.map(item => one.key === 'recommend' ? recommendRow(item, lead) : row(item, ui, now)).join('')}</ul>`).join('')}</div>`
      + `<section class="lm-stage-now" aria-label="${esc(now ? now.title : title(lead))}">${now ? nowHTML(now, ui) : leadHTML(lead, ui)}</section>${side}</div></div>`;
  }
  /* 换中间那一部：只换这一块，别的不重画 */
  function turn(button, id) {
    picked = id;
    const { now, lead } = plan(stage.items), box = root.querySelector('.lm-stage-now');
    for (const one of root.querySelectorAll('.lm-pick-show[aria-pressed]')) one.setAttribute('aria-pressed', String(one === button));
    box.innerHTML = now ? nowHTML(now, stage.ui) : leadHTML(lead, stage.ui); box.setAttribute('aria-label', now ? now.title : title(lead));
    box.classList.remove('is-turning'); void box.offsetWidth; box.classList.add('is-turning');
    void askSummary(); void askPictures();
  }
  /* 没有停帧时中间那段简介：自己的片子问库，推荐的问资料站；问过的留着 */
  async function askSummary() {
    const node = root?.querySelector('.lm-stage-now [data-summary]'), id = node?.dataset.summary;
    if (!id || summaries.has(id)) return;
    summaries.set(id, '');
    const own = id.startsWith('work:'), one = own ? null : list().find(item => item.id === id);
    const text = own ? (await env.api('video_detail', { id: id.slice(5), brief: true }).catch(() => null))?.work?.summary : (await env.api('video_recommend', { operation: 'about', id, title: one?.title, locale: env.locale() }).catch(() => null))?.summary;
    if (!text) { summaries.delete(id); return; }
    /* 资料站的段落常用一串空格隔开 */
    const tidy = text.replace(/[ \t\u3000]{2,}/g, ' ');
    summaries.set(id, tidy);
    const here = root?.querySelector(`.lm-stage-now [data-summary="${CSS.escape(id)}"]`); if (here) here.textContent = tidy;
  }
  /* 作品墙下面：推荐，和墙上的封面一样大；第一屏放过的不再放 */
  function nextHTML({ esc }) {
    const all = list().filter(one => !stage?.used.includes(one) && !stage?.side?.includes(one)); if (!all.length) return '';
    const from = round * NEXT % all.length, shown = [...all.slice(from), ...all.slice(0, from)].slice(0, NEXT);
    return `<section class="lm-next" aria-label="${esc(words().next)}"><header class="lm-row-head"><h2>${esc(words().next)}</h2>${all.length > NEXT ? `<button type="button" class="mg-btn lm-another" data-recommend-next>${esc(words().another)}</button>` : ''}</header><div class="lm-grid lm-more">${shown.map(one => `<div class="lm-card"><button type="button" class="lm-card-hit" data-recommend="${esc(one.id)}"><span class="lm-cover" data-poster-of="${esc(one.id)}">${poster(one)}</span><span class="lm-title">${esc(title(one))}</span><span class="lm-meta">${esc(reasonText(one.reason, env.locale()))}</span></button></div>`).join('')}</div></section>`;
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
  /* 右边那一列：口碑榜；作品榜还没有影视的榜时放推荐，推荐也没有就不占地方 */
  function topHTML(used) {
    const data = charts.get(chartKey()), { esc } = env, w = words(); stage.side = [];
    if (data?.items?.length) {
      const name = one => env.locale() === 'zh' && one.zh || one.title, sources = (data.sources || []).filter(Boolean);
      const site = one => one.id.endsWith('-year') ? w.lately(one.name) : one.name;
      return `<section class="lm-stage-top lm-charts" aria-label="${esc(w.charts)}"><header><h2>${esc(w.charts)}</h2>${sources.length > 1 ? `<label><span class="lm-sr">${esc(w.source)}</span><select data-chart-source>${sources.map(one => `<option value="${esc(one.id)}"${one.id === data.source ? ' selected' : ''}>${esc(site(one))}</option>`).join('')}</select></label>` : ''}</header>`
        + `<ol role="list">${data.items.slice(0, CHART).map((one, at) => `<li><button type="button" class="lm-pick-show" ${one.mine?.kind === 'video' ? `data-open-book="${esc('video:' + one.mine.id)}"` : `data-chart-open="${esc(one.url || '')}"`}><i class="lm-rank">${one.rank || at + 1}</i><span class="lm-cover">${one.cover ? still(one.cover, '') : `<span class="lm-ph" data-kind="video" data-tone="0"><b>${esc(name(one))}</b></span>`}</span><span class="lm-pick-body"><b>${esc(name(one))}</b><small>${metaLine([w.forms[boardOf()], one.year || ''], esc)}</small></span>${one.score ? `<b class="lm-score">${esc(Number(one.score).toFixed(1))}</b>` : ''}</button></li>`).join('')}</ol></section>`;
    }
    if (boards && charts.has(chartKey())) return '<section class="lm-stage-top" aria-hidden="true"></section>';
    const rest = list().filter(one => !used.includes(one)).slice(0, CHART); stage.side = rest;
    return rest.length ? `<section class="lm-stage-top" aria-label="${esc(w.recommend)}"><header><h2>${esc(w.recommend)}</h2></header><ol role="list">${rest.map(one => recommendRow(one)).join('')}</ol></section>` : '';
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
    if (data && data.board !== board) { boards = false; redraw(); return; }
    if (!data?.items?.length) { charts.delete(at); if (at === chartKey()) redraw(); return; }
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
    words, halfway, stageHTML, nextHTML, barHTML,
    mount(main, { items }) {
      root = main;
      const stop = place(main.querySelector('.vh-slot'), items, { ...env.watch(), compact: true }), rows = main.querySelector('.lm-stage-list'), life = new AbortController();
      if (rows) { rows.scrollTop = scrolled; rows.addEventListener('scroll', () => { scrolled = rows.scrollTop; }, { signal: life.signal, passive: true }); }
      main.querySelector('[data-chart-source]')?.addEventListener('change', event => { chosen[boardOf()] = event.target.value; void askCharts(); redraw(); }, { signal: life.signal });
      /* 推荐墙只留整行 */
      const wall = main.querySelector('.lm-more'), whole = new ResizeObserver(() => requestAnimationFrame(() => { if (!wall.isConnected) return; const columns = getComputedStyle(wall).gridTemplateColumns.split(' ').length, keep = Math.max(columns, Math.floor(wall.children.length / columns) * columns); [...wall.children].forEach((one, at) => { one.hidden = at >= keep; }); }));
      if (wall) whole.observe(wall);
      void askRecommend(items); void askCharts(); void askPictures(); void askNames(); void askSummary();
      return () => { life.abort(); whole.disconnect(); if (root === main) root = null; stop(); };
    },
    /* 这一块自己的按钮；认了就返回 true */
    press(button, data) {
      if (data.watch) { watchPlay(data.watch); return true; }
      if (data.stage || data.stageRecommend) { turn(button, data.stage || data.stageRecommend); return true; }
      if (data.recommend) { void about(data.recommend); return true; }
      if ('recommendNext' in data) { round += 1; redraw(); return true; }
      if (data.videoForm) { const form = data.videoForm; prefs.video = { form, language: prefs.video.language && SPEAKS[form] && SPEAKS[form] !== prefs.video.language ? '' : prefs.video.language }; round = 0; remember(); redraw(); return true; }
      if (data.videoLanguage) { const language = prefs.video.language === data.videoLanguage ? '' : data.videoLanguage, speaks = SPEAKS[prefs.video.form]; prefs.video = { form: language && speaks && speaks !== language ? 'all' : prefs.video.form, language }; round = 0; remember(); redraw(); return true; }
      if ('chartOpen' in data) { if (data.chartOpen) void env.api('charts_open', { url: data.chartOpen }).catch(() => {}); return true; }
      return false;
    }
  };
}
