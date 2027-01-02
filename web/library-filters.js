// SPDX-License-Identifier: GPL-3.0-or-later
/* 游戏库筛选：类型、题材、品牌、时长、年代、游玩状态、适配、引擎、有没有中文版。
   作品资料（game.work）由 services/game-metadata.cjs 给出，类型、题材、时长的三语名称在 model.workLabels；
   这里只按它筛选、计数和显示。视觉和交互沿用书架分类（novel-categories.js）：可多选，每项后面是点下去以后剩几部。
   选中的条件存在 localStorage（megulit-library-filters），重启后还在；筛选按钮上的数字说明有几个条件在生效。
   2026-12-12 (user: 这个筛选栏首先放回去没有过渡动画 其次设计非常丑 很难用 必须好好优化): 面板改成胶囊下方的一块毛玻璃，
   左边列维度、右边放选项；已选条件汇总在顶部、能单独移除；选项多的维度能在里面搜；展开收起有过渡，能中途打断。 */
import { embedStatus, embedStatusName } from './embed-status.js';
import { KINDS, STATUS_KEYS, libraryStatusName } from './library-items.js';
import { BANDS, difficultyBand, difficultyWords } from './difficulty.js';

const messages = {
  zh: {
    filter: '筛选', clear: '清空', total: count => `${count} 部`, pending: '作品资料更新中', hint: '选几个条件来筛选库', find: facet => `在「${facet}」里找`, remove: name => `移除「${name}」`,
    kind: { gal: 'Galgame', otome: '乙女游戏', novel: '小说', comic: '漫画', video: '影视' },
    facets: { kind: '作品类型', sub: '细分类别', genres: '类型', themes: '题材', brand: '品牌 / 社团', length: '时长', difficulty: '学习难度', year: '年代', play: '打开记录', adapt: '适配', engine: '引擎', chinese: '中文', installed: '安装', source: '来源', time: '阅读时长',
      libraryStatus: '标记状态', releasedFrom: '发行年月', releasedTo: '发行年月', releaseYear: '发行 / 出版年份', language: '语言', author: '作者', publication: '连载状态', format: '文件格式', availability: '文件可用性' },
    range: { from: month => `${month} 起`, to: month => `至 ${month}` },
    year: { 2020: '2020 年以后', 2015: '2015–2019', 2010: '2010–2014', 2005: '2005–2009', 2000: '2000–2004', 1990: '2000 年以前' },
    play: { recent: '近 30 天打开过', earlier: '更早打开过', never: '没开过' },
    chinese: { yes: '有中文版', no: '没有中文版' },
    installed: { yes: '已安装', no: '未安装' },
    source: { steam: 'Steam', folder: '游戏文件夹', scan: '自动发现', manual: '手动添加', planned: '还没装', local: '本地导入', hosted: '我的书库', wish: '待读书', syosetu: '成为小说家吧', aozora: '青空文库', 'jump-plus': '少年 Jump+', 'book-site': '自定义来源', website: '自定义网站' },
    format: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: '图片漫画', web: '网页版', wish: '仅书目' },
    availability: { local: '本地文件可用', missing: '本地文件缺失', web: '在线阅读', wish: '仅书目' },
    time: { 0: '还没读过', 1: '1 小时内', 2: '1–5 小时', 3: '5–20 小时', 4: '20 小时以上' }
  },
  en: {
    filter: 'Filter', clear: 'Clear all', total: count => count === 1 ? '1 game' : `${count} games`, pending: 'Updating work details', hint: 'Pick a few conditions to filter the library', find: facet => `Find in ${facet}`, remove: name => `Remove ${name}`,
    kind: { gal: 'Galgame', otome: 'Otome', novel: 'Novels', comic: 'Comics', video: 'Shows & films' },
    facets: { kind: 'Type', sub: 'Subcategory', genres: 'Genre', themes: 'Theme', brand: 'Brand / studio', length: 'Length', difficulty: 'Learning difficulty', year: 'Release period', play: 'Last opened', adapt: 'Support', engine: 'Engine', chinese: 'Chinese', installed: 'Installed', source: 'Source', time: 'Reading time',
      libraryStatus: 'Status', releasedFrom: 'Released', releasedTo: 'Released', releaseYear: 'Release or publication year', language: 'Language', author: 'Author', publication: 'Publication status', format: 'File format', availability: 'File availability' },
    range: { from: month => `From ${month}`, to: month => `Until ${month}` },
    year: { 2020: '2020 and later', 2015: '2015–2019', 2010: '2010–2014', 2005: '2005–2009', 2000: '2000–2004', 1990: 'Before 2000' },
    play: { recent: 'In the last 30 days', earlier: 'More than 30 days ago', never: 'Never opened' },
    chinese: { yes: 'Has a Chinese release', no: 'No Chinese release' },
    installed: { yes: 'Installed', no: 'Not installed' },
    source: { steam: 'Steam', folder: 'Game folder', scan: 'Found by scan', manual: 'Added by hand', planned: 'Not installed yet', local: 'Local import', hosted: 'My library', wish: 'Reading list', syosetu: 'Syosetu', aozora: 'Aozora Bunko', 'jump-plus': 'Shōnen Jump+', 'book-site': 'Custom book site', website: 'Custom website' },
    format: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: 'Image comic', web: 'Web book', wish: 'Catalog entry' },
    availability: { local: 'Local file available', missing: 'Local file missing', web: 'Read online', wish: 'Catalog only' },
    time: { 0: 'Not read yet', 1: 'Under 1 hour', 2: '1–5 hours', 3: '5–20 hours', 4: 'Over 20 hours' }
  },
  ja: {
    filter: '絞り込み', clear: 'すべて解除', total: count => `${count} 本`, pending: '作品情報を更新中', hint: '条件を選んでライブラリを絞り込みます', find: facet => `「${facet}」内を検索`, remove: name => `「${name}」を外す`,
    kind: { gal: 'ギャルゲー', otome: '乙女ゲーム', novel: '小説', comic: '漫画', video: 'アニメ・ドラマ' },
    facets: { kind: '作品の種類', sub: 'サブカテゴリ', genres: 'ジャンル', themes: '題材', brand: 'ブランド・サークル', length: '長さ', difficulty: '学習難易度', year: '年代', play: '開いた履歴', adapt: '対応', engine: 'エンジン', chinese: '中国語', installed: 'インストール', source: '入手元', time: '読書時間',
      libraryStatus: 'ステータス', releasedFrom: '発売年月', releasedTo: '発売年月', releaseYear: '発売年・出版年', language: '言語', author: '著者', publication: '連載状況', format: 'ファイル形式', availability: 'ファイルの保存状況' },
    range: { from: month => `${month} から`, to: month => `${month} まで` },
    year: { 2020: '2020年以降', 2015: '2015–2019', 2010: '2010–2014', 2005: '2005–2009', 2000: '2000–2004', 1990: '2000年より前' },
    play: { recent: '過去30日以内', earlier: '30日より前', never: '未開封' },
    chinese: { yes: '中国語版あり', no: '中国語版なし' },
    installed: { yes: 'インストール済み', no: '未インストール' },
    source: { steam: 'Steam', folder: 'ゲームフォルダー', scan: '自動検出', manual: '手動で追加', planned: 'まだ入れていない', local: 'ローカル取込', hosted: 'マイライブラリ', wish: '読みたい本', syosetu: '小説家になろう', aozora: '青空文庫', 'jump-plus': '少年ジャンプ＋', 'book-site': 'カスタム書籍サイト', website: 'カスタムサイト' },
    format: { epub: 'EPUB', pdf: 'PDF', txt: 'TXT', comic: '画像漫画', web: 'Web 版', wish: '書誌のみ' },
    availability: { local: 'ローカルファイルあり', missing: 'ファイルが見つからない', web: 'オンラインで読む', wish: '書誌のみ' },
    time: { 0: 'まだ読んでいない', 1: '1 時間未満', 2: '1–5 時間', 3: '5–20 時間', 4: '20 時間以上' }
  }
};
export const filterMessages = locale => messages[locale] || messages.zh;

/* 每个分面：all 表示多选时要同时具备（类型、题材）；其余多选是「其中之一」。ordered 的按固定顺序排，别的按数量排。 */
const FACETS = [
  { key: 'kind', ordered: KINDS },
  { key: 'sub' }, { key: 'genres', all: true }, { key: 'themes', all: true },
  { key: 'releaseYear' }, { key: 'language' }, { key: 'brand' }, { key: 'author' },
  { key: 'libraryStatus', ordered: [...STATUS_KEYS, 'unmarked'], fixed: true },
  { key: 'installed', ordered: ['yes', 'no'], fixed: true },
  { key: 'source', ordered: ['steam', 'folder', 'scan', 'manual', 'planned', 'local', 'hosted', 'syosetu', 'wish'] },
  { key: 'availability', ordered: ['local', 'web', 'wish', 'missing'] },
  { key: 'format' }, { key: 'publication', ordered: ['releasing', 'finished', 'hiatus', 'cancelled', 'upcoming'] },
  { key: 'length', ordered: ['1', '2', '3', '4', '5'] },
  { key: 'difficulty', ordered: BANDS },
  /* 年代保留原有游戏分组和存储值。精确年份独立存，旧动态收藏夹不会把 2010–2014 变成只看 2010。 */
  { key: 'year', ordered: ['2020', '2015', '2010', '2005', '2000', '1990'] },
  { key: 'play', ordered: ['recent', 'earlier', 'never'] },
  { key: 'adapt', ordered: ['verified', 'supported', 'pending', 'readonly', 'unsupported', 'unknown'] },
  { key: 'engine' }, { key: 'chinese', ordered: ['yes', 'no'] },
  { key: 'time', ordered: ['0', '1', '2', '3', '4'] }
];
const timeBucket = seconds => !seconds ? '0' : seconds < 3600 ? '1' : seconds < 5 * 3600 ? '2' : seconds < 20 * 3600 ? '3' : '4';
const RECENT_SECONDS = 30 * 86400;
const yearBucket = year => year >= 2020 ? '2020' : year >= 2015 ? '2015' : year >= 2010 ? '2010' : year >= 2005 ? '2005' : year >= 2000 ? '2000' : '1990';
const one = value => value ? [String(value)] : [];
const yearOf = value => /^[12]\d{3}$/.test(String(value)) ? one(value) : [];
const languageOf = code => String(code || '').trim().toLowerCase().match(/^([a-z]{2,3})(?:[-_]|$)/)?.[1] || '';
/* 发行年月范围：releasedFrom / releasedTo 各是空数组或一个 'YYYY-MM'，和其他条件一样存进 localStorage 和动态收藏夹。
   作品只知道年份时按整年算；和范围有重叠就算在内。设了范围时，没有日期的作品不列。 */
export const RANGE_KEYS = ['releasedFrom', 'releasedTo'];
const MONTH = /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/;
export const emptyFilters = () => ({ ...Object.fromEntries(FACETS.map(facet => [facet.key, []])), releasedFrom: [], releasedTo: [] });
const emptyValues = Object.fromEntries(FACETS.map(facet => [facet.key, []]));
/* 用户输入的年月：2015、2015-4、2015/04、2015.4、2015年4月 都认；只写年份时起点取 1 月、终点取 12 月。认不出返回空串。 */
export function parseMonth(text, end = false) {
  const m = String(text || '').trim().match(/^(\d{4})\s*(?:(?:[-/.年]\s*(\d{1,2})\s*月?)|年)?$/);
  if (!m) return '';
  const month = m[2] ? Number(m[2]) : end ? 12 : 1;
  const value = `${m[1]}-${String(month).padStart(2, '0')}`;
  return MONTH.test(value) ? value : '';
}
const spanOf = released => {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(String(released || ''));
  return m ? m[2] ? [`${m[1]}-${m[2]}`, `${m[1]}-${m[2]}`] : [`${m[1]}-01`, `${m[1]}-12`] : null;
};
const inRange = (values, state) => {
  const from = state?.releasedFrom?.[0], to = state?.releasedTo?.[0];
  if (!from && !to) return true;
  const span = spanOf(values.released);
  return !!span && (!from || span[1] >= from) && (!to || span[0] <= to);
};

/* 每个版本单独匹配，同一张书卡只计一次。保留首版的字段供原有排序和分组使用。 */
export function gameFacets(game, now = Date.now() / 1000) {
  const work = game.work, played = game.lastPlayedAt || 0;
  const play = [played || game.readingSeconds ? (now - played <= RECENT_SECONDS ? 'recent' : 'earlier') : 'never'];
  const libraryStatus = [game.libraryStatus || 'unmarked'];
  const difficulty = one(difficultyBand(game));
  if (game.isBook) {
    const editions = game.filterEditions?.length ? game.filterEditions : [{}];
    const variants = editions.map(edition => {
      const c = edition.classification || {};
      const availability = edition.format === 'web' ? 'web' : edition.format === 'wish' ? 'wish'
        : edition.local ? 'local' : ['local', 'hosted'].includes(edition.source) ? 'missing' : '';
      return {
        ...emptyValues, kind: [c.kind || game.kind], play, libraryStatus, difficulty,
        sub: one(c.sub), genres: c.genres || [], themes: c.themes || [], publication: one(c.status),
        author: one(edition.author || game.author), language: one(languageOf(edition.language)), releaseYear: yearOf(edition.year), released: String(edition.year || ''),
        source: one(edition.source), format: one(edition.format), availability: one(availability)
      };
    });
    return variants.length === 1 ? variants[0] : { ...variants[0], variants };
  }
  const values = { ...gameValues(game, play, libraryStatus), difficulty };
  if (!(game.versions?.length > 1)) return values;
  /* 同一作品的几个版本（library-entry-groups.js 合并的）：来源、引擎、适配、安装、语言按各版本自己的算，任一版本命中即这部作品命中；玩没玩过、时长、状态、难度是整部作品的 */
  return { ...values, variants: game.versions.map(version => ({ ...gameValues(version, play, libraryStatus), time: values.time, difficulty })) };
}
function gameValues(game, play, libraryStatus) {
  const work = game.work;
  return {
    ...emptyValues, kind: [work?.genres?.includes('otome') ? 'otome' : 'gal'],
    genres: work?.genres || [], themes: work?.themes || [],
    brand: (work?.developers || []).map(item => item.id),
    length: one(work?.length), year: work?.year ? [yearBucket(work.year)] : [], releaseYear: yearOf(work?.year), released: work?.released || String(work?.year || ''),
    language: [...new Set((work?.languages || []).map(languageOf).filter(Boolean))],
    play, libraryStatus, adapt: [embedStatus(game, 'en').kind], engine: one(game.engine),
    chinese: work ? [work.chinese ? 'yes' : 'no'] : [],
    installed: [game.available ? 'yes' : 'no'], source: game.executable === '' ? ['planned'] : game.librarySources || [game.source || 'manual'], time: [timeBucket(game.readingSeconds)]
  };
}

const selected = (state, key) => Array.isArray(state?.[key]) && state[key].length > 0;
export const filtersActive = state => FACETS.some(({ key }) => selected(state, key)) || RANGE_KEYS.some(key => selected(state, key));
const matches = (values, state, { key, all }) => all
  ? state[key].every(item => values[key].includes(item)) : state[key].some(item => values[key].includes(item));
export function matchesFilters(values, state) {
  if (values.variants) return values.variants.some(version => matchesFilters(version, state));
  return inRange(values, state) && FACETS.every(facet => !selected(state, facet.key) || matches(values, state, facet));
}

/* 每个版本只比较一次已选条件。只差一个「任一」维度时，它在该维度的其他选项中仍可计数。
   类型和题材是「同时具有」，只计已经满足所有条件的作品。每一项用最后计过的卡片序号去重，
   不为每个作者、社团和年份重新扫描作品库。 */
function collectOptions(games, state, now, unified) {
  const active = FACETS.filter(({ key }) => selected(state, key));
  const buckets = Object.fromEntries(FACETS.map(({ key }) => [key, new Map()]));
  let total = 0;
  games.forEach((game, index) => {
    const values = gameFacets(game, now);
    let hit = false;
    for (const row of values.variants || [values]) {
      const failures = active.filter(facet => !matches(row, state, facet)), outside = !inRange(row, state);
      const otherKind = unified && selected(state, 'kind') && !state.kind.includes(row.kind[0]);
      if (!failures.length && !outside) hit = true;
      for (const facet of FACETS) {
        const { key, all } = facet;
        if (otherKind && key !== 'kind') continue;
        const eligible = !outside && (!failures.length || (!all && failures.length === 1 && failures[0] === facet));
        const bucket = buckets[key];
        for (const value of row[key]) {
          let entry = bucket.get(value);
          if (!entry) { entry = { present: 0, count: 0 }; bucket.set(value, entry); }
          if (entry.seen !== index) { entry.seen = index; entry.present++; }
          if (eligible && entry.matched !== index) { entry.matched = index; entry.count++; }
        }
      }
    }
    if (hit) total++;
  });
  const facets = [];
  for (const { key, ordered, fixed } of FACETS) {
    const bucket = buckets[key], chosen = selected(state, key) ? state[key] : [];
    const useful = unified ? bucket.size || key === 'kind' : [...bucket.values()].some(item => item.present < games.length);
    if (!useful && !chosen.length) continue;
    /* 即使尚无已完成的作品，也能先把「已完成」存成动态收藏夹。 */
    const values = new Set([...(unified && (key === 'kind' || fixed) ? ordered : []), ...bucket.keys(), ...chosen]);
    const options = [...values].map(value => ({ key: value, selected: chosen.includes(value), count: bucket.get(value)?.count || 0 }))
      .filter(option => unified || option.count || option.selected);
    const rank = value => ordered?.includes(value) ? ordered.indexOf(value) : Infinity;
    options.sort((a, b) => key === 'releaseYear' ? Number(b.key) - Number(a.key)
      : rank(a.key) - rank(b.key) || b.count - a.count || a.key.localeCompare(b.key));
    facets.push({ key, selected: chosen.length, options });
  }
  return { total, facets };
}

/* 旧游戏库只显示能缩小结果的条件。 */
export function filterOptions(games, state, now = Date.now() / 1000) {
  return collectOptions(games, state, now, false);
}

/* 统一库和筛选面板的公共接口。传入搜索词和当前范围内、尚未应用筛选的条目。
   返回按类型裁剪的维度、可见名称、组合方式、取值、计数和选择状态。 */
export function libraryFilterOptions(items, state = filterSnapshot(), { locale = 'zh', labels = {}, now = Date.now() / 1000 } = {}) {
  const { total, facets } = collectOptions(items, state, now, true);
  const text = filterMessages(locale), names = new Map();
  for (const item of items) for (const dev of item.work?.developers || []) names.set(dev.id, dev.name);
  return { total, facets: facets.map(facet => ({
    ...facet, name: text.facets[facet.key], mode: FACETS.find(f => f.key === facet.key).all ? 'all' : 'any',
    options: facet.options.map(option => ({
      ...option, name: facet.key === 'brand' ? names.get(option.key) || option.key
        : filterValueName(facet.key, option.key, items, labels, locale, state?.kind || [])
    }))
  })) };
}

const STORE = 'megulit-library-filters';
const state = emptyFilters();
function setFilters(next) {
  for (const { key } of FACETS) state[key] = Array.isArray(next?.[key])
    ? [...new Set(next[key].filter(item => typeof item === 'string' && item))].slice(0, 200) : [];
  for (const key of RANGE_KEYS) state[key] = Array.isArray(next?.[key]) && MONTH.test(next[key][0]) ? [next[key][0]] : [];
}
export function restoreLibraryFilters() {
  try { setFilters(JSON.parse(localStorage.getItem(STORE) || '{}')); } catch {}
}
restoreLibraryFilters();
const remember = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch {} };
let open = false;
let tab = 'genres';
const finds = {};
const MANY = 12;
/* 游戏库列表（series-library.js 的 libraryEntries）按它取结果。 */
export const libraryFilter = {
  active: () => filtersActive(state),
  passes: game => matchesFilters(gameFacets(game), state)
};

/* 一个条件的显示名：类型、题材、时长取 model.workLabels，品牌取作品资料里的名字，其余取上面的三语文案 */
const languageNames = new Map();
const VIDEO_FORMS = { anime: { zh: '动画', en: 'Animation', ja: 'アニメ' }, series: { zh: '电视剧', en: 'TV series', ja: 'ドラマ' }, film: { zh: '电影', en: 'Films', ja: '映画' } };
export function filterValueName(facet, key, list, labels, locale, kinds = state.kind) {
  const text = filterMessages(locale);
  const books = labels?.books;
  const localized = entry => entry?.[locale] || entry?.zh || key;
  if (facet === 'genres' || facet === 'themes' || facet === 'length') return localized(labels?.[facet]?.[key] || books?.[facet]?.[key]);
  if (facet === 'difficulty') return difficultyWords(locale).names[key] || key;
  if (facet === 'sub') return VIDEO_FORMS[key] ? localized(VIDEO_FORMS[key]) : localized(books?.sub?.novel?.[key] || books?.sub?.comic?.[key]);
  if (facet === 'publication') return localized(books?.status?.[key]);
  if (facet === 'libraryStatus') {
    const types = new Set((kinds || []).map(kind => kind === 'comic' || kind === 'novel' ? 'book' : kind === 'video' ? 'mixed' : 'game'));
    return libraryStatusName(key, locale, types.size === 1 ? [...types][0] : 'mixed');
  }
  if (facet === 'language') {
    try {
      if (!languageNames.has(locale)) languageNames.set(locale, new Intl.DisplayNames([locale], { type: 'language' }));
      return languageNames.get(locale).of(key) || key;
    } catch { return key; }
  }
  if (facet === 'brand') return list.find(game => game.work?.developers?.some(item => item.id === key))?.work.developers.find(item => item.id === key).name || key;
  if (facet === 'adapt') return embedStatusName(key, locale);
  if (facet === 'engine') return key;
  return Object.hasOwn(text[facet] || {}, key) ? text[facet][key] : key;
}
/* 管理视图在网格上方把已选条件排成胶囊（library-manage.js）：列出、单个移除、全部清空。面板和胶囊用的是同一份 state。 */
export function appliedFilters(list, labels, locale) {
  const text = filterMessages(locale);
  return [...FACETS.flatMap(({ key }) => state[key].map(item => ({ facet: key, key: item, facetName: text.facets[key], name: filterValueName(key, item, list, labels, locale) }))),
    ...rangeApplied(text).map(item => ({ ...item, facetName: text.facets[item.facet] }))];
}
/* 生效中的发行年月（新版浮层里设的），旧版面板和新版胶囊都按它列成能单独去掉的标签 */
const rangeApplied = text => RANGE_KEYS.flatMap(key => state[key].map(item => ({ facet: key, key: item, name: text.range[key === 'releasedFrom' ? 'from' : 'to'](item) })));
export function removeFilter(facet, key) {
  if (!Object.hasOwn(state, facet)) return;
  state[facet] = state[facet].filter(item => item !== key);
  remember();
}
export function clearFilters() {
  Object.assign(state, emptyFilters());
  remember();
}
/* 管理视图的筛选浮层（library-manage.js）：勾一项、整体快照（存成动态合集）、整体换上（套用动态合集） */
export function toggleFilter(facet, key) {
  if (!Object.hasOwn(state, facet) || typeof key !== 'string' || !key) return;
  state[facet] = state[facet].includes(key) ? state[facet].filter(item => item !== key) : [...state[facet], key];
  remember();
}
export const filterSnapshot = () => Object.fromEntries([...FACETS.map(({ key }) => key), ...RANGE_KEYS].map(key => [key, [...state[key]]]));
/* 设发行年月范围（筛选浮层的年份组）：值是 'YYYY-MM' 或空串；起点晚于终点时两端对调。 */
export function setReleaseRange(from, to) {
  const ok = value => MONTH.test(value) ? [value] : [];
  const [a, b] = from && to && from > to ? [to, from] : [from, to];
  state.releasedFrom = ok(a); state.releasedTo = ok(b);
  remember();
}
export function applyFilters(next) {
  setFilters(next);
  remember();
}
/* 一组条件（动态合集存的那种）下这部游戏在不在 */
export function passesFilters(game, filters, now = Date.now() / 1000) {
  return matchesFilters(gameFacets(game, now), filters);
}

const funnel = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16l-6.2 7.4V18l-3.6 2v-7.6Z"/></svg>';

/* 筛选按钮放进搜索胶囊右侧，面板展开在胶囊下方。games() 给出当前搜索词下的全部游戏，labels() 给出 model.workLabels，
   pending() 表示作品资料还没取全；onChange 在条件变了以后重画结果。 */
export function mountLibraryFilters({ pod, side, locale, esc, games, labels, pending = () => false, onChange, intercept = () => false }) {
  const text = filterMessages(locale);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button lf-toggle';
  button.setAttribute('aria-label', text.filter);
  button.title = text.filter;
  button.setAttribute('aria-controls', 'library-filters');
  const panel = document.createElement('div');
  panel.className = 'lf-panel';
  panel.id = 'library-filters';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', text.filter);
  side.prepend(button);
  pod.append(panel);

  const name = (facet, key, list) => filterValueName(facet, key, list, labels(), locale);

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let closing = 0;
  /* open: shown at once, then the state flips on the next frame so opacity and position transition in. close: the state flips
     back, the panel hides when its transition ends. Either can start while the other is running. */
  function show(next) {
    const main = pod.closest('.main');
    open = next;
    button.setAttribute('aria-expanded', String(open));
    pod.classList.toggle('lf-open', open);
    main?.classList.toggle('lf-open', open);
    main?.style.setProperty('--lf-height', (open ? panel.offsetHeight + 14 : 0) + 'px');
    const ticket = ++closing;
    if (open) {
      panel.hidden = false; draw();
      main?.style.setProperty('--lf-height', panel.offsetHeight + 14 + 'px');
      if (reduced()) { panel.dataset.lfState = 'open'; return; }
      panel.dataset.lfState = 'enter';
      requestAnimationFrame(() => requestAnimationFrame(() => { if (ticket === closing && open) panel.dataset.lfState = 'open'; }));
      return;
    }
    if (reduced() || panel.hidden) { panel.dataset.lfState = 'closed'; panel.hidden = true; return; }
    panel.dataset.lfState = 'closing';
    const done = () => { if (ticket === closing && !open) { panel.hidden = true; panel.dataset.lfState = 'closed'; } };
    panel.addEventListener('transitionend', event => { if (event.target === panel) done(); }, { once:true });
    setTimeout(done, 340);
  }

  /* the panel never runs past the window: it takes the room under the search pod, and its body scrolls inside */
  const fit = () => {
    if (panel.hidden) return;
    const box = pod.getBoundingClientRect(), width = panel.offsetWidth, centre = box.left + box.width / 2;
    panel.style.maxHeight = Math.max(180, innerHeight - box.bottom - 26) + 'px';
    /* centred on the pod, but kept 16 px inside the window on both sides */
    const left = Math.min(Math.max(centre - width / 2, 16), innerWidth - 16 - width);
    panel.style.setProperty('--lf-shift', (left - (centre - width / 2)) + 'px');
  };
  addEventListener('resize', fit);
  function draw() {
    const active = filtersActive(state);
    const selected = [...FACETS.map(facet => facet.key), ...RANGE_KEYS].reduce((sum, key) => sum + state[key].length, 0);
    button.setAttribute('aria-expanded', String(open));
    button.classList.toggle('lf-on', active);
    button.innerHTML = funnel + (selected ? `<small>${selected}</small>` : '');
    if (panel.hidden) return;
    const list = games();
    const { total, facets } = filterOptions(list, state);
    if (!facets.some(facet => facet.key === tab)) tab = facets[0]?.key || 'genres';
    const focused = panel.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    const scroll = panel.querySelector('.lf-options')?.scrollTop || 0;
    const current = facets.find(facet => facet.key === tab);
    const find = (finds[tab] || '').trim().toLowerCase();
    /* 2026-12-15 (#2405 评审)：新版设的发行年月在旧版里照样生效，这里一并列出、能去掉，不再显示「选几个条件」 */
    const applied = [...FACETS.flatMap(({ key }) => state[key].map(item => ({ facet:key, key:item, name:name(key, item, list) }))), ...rangeApplied(text)];
    const chips = current ? current.options.filter(item => !find || name(tab, item.key, list).toLowerCase().includes(find) || item.selected) : [];
    panel.innerHTML = `<div class="lf-head">
      <div class="lf-applied">${applied.length ? applied.map(item => `<button type="button" class="lf-tag" data-lf-applied-facet="${item.facet}" data-lf-applied-key="${esc(item.key)}" aria-label="${esc(text.remove(item.name))}" title="${esc(text.remove(item.name))}"><span>${esc(text.facets[item.facet])}</span>${esc(item.name)}<i aria-hidden="true">×</i></button>`).join('')
        : `<span class="lf-hint">${esc(text.hint)}</span>`}</div>
      <span class="lf-total" role="status">${esc(text.total(total))}${pending() ? ` · ${esc(text.pending)}` : ''}</span>
      ${active ? `<button type="button" class="lf-clear" data-lf-clear>${esc(text.clear)}</button>` : ''}
    </div>
    <div class="lf-body"><div class="lf-tabs" role="tablist" aria-orientation="vertical" aria-label="${esc(text.filter)}">${facets.map(facet =>
        `<button type="button" role="tab" class="lf-tab" data-lf-tab="${facet.key}" aria-selected="${facet.key === tab}" tabindex="${facet.key === tab ? 0 : -1}"${facet.selected ? ' data-lf-selected' : ''}>${
          esc(text.facets[facet.key])}${facet.selected ? `<small>${facet.selected}</small>` : ''}</button>`).join('')}</div>
      <div class="lf-pane">${current && current.options.length > MANY ? `<input class="lf-find" type="search" data-lf-find="${tab}" value="${esc(finds[tab] || '')}" placeholder="${esc(text.find(text.facets[tab]))}" aria-label="${esc(text.find(text.facets[tab]))}">` : ''}
      ${current ? `<div class="lf-options" role="group" aria-label="${esc(text.facets[tab])}">${chips.map(item =>
      `<button type="button" class="lf-chip" data-lf-facet="${tab}" data-lf-key="${esc(item.key)}" aria-pressed="${item.selected}">${
        esc(name(tab, item.key, list))}<small>${item.count}</small></button>`).join('')}</div>` : ''}</div></div>`;
    const options = panel.querySelector('.lf-options');
    if (options) options.scrollTop = scroll;
    if (focused) (focused.lfTab ? panel.querySelector(`[data-lf-tab="${focused.lfTab}"]`)
      : focused.lfFind ? panel.querySelector('[data-lf-find]')
      : focused.lfFacet ? panel.querySelector(`[data-lf-facet="${focused.lfFacet}"][data-lf-key="${CSS.escape(focused.lfKey || '')}"]`) : null
    )?.focus({ preventScroll: true });
    fit();
    const findBox = panel.querySelector('[data-lf-find]');
    if (findBox && focused?.lfFind) findBox.setSelectionRange(findBox.value.length, findBox.value.length);
  }

  /* 列表视图按面板的高度把封面往下让（library-filters.css）；窗口缩放后选项换行，高度跟着变。 */
  const resize = new ResizeObserver(() => pod.closest('.main')?.style.setProperty('--lf-height', (open ? panel.offsetHeight + 14 : 0) + 'px'));
  resize.observe(panel);
  /* intercept：游戏库「管理」视图用自己的多栏浮层（library-manage.js），这个按钮交给它开关 */
  button.addEventListener('click', () => { if (intercept()) { if (open) show(false); return; } show(!open); });
  panel.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.lfTab) { tab = target.dataset.lfTab; draw(); return; }
    if ('lfClear' in target.dataset) Object.assign(state, emptyFilters());
    else if (target.dataset.lfAppliedFacet) {
      const { lfAppliedFacet: facet, lfAppliedKey: key } = target.dataset;
      state[facet] = state[facet].filter(item => item !== key);
    } else if (target.dataset.lfFacet) {
      const { lfFacet: facet, lfKey: key } = target.dataset;
      state[facet] = state[facet].includes(key) ? state[facet].filter(item => item !== key) : [...state[facet], key];
    } else return;
    remember();
    draw();
    onChange();
  });
  panel.addEventListener('input', event => { if (event.target.dataset.lfFind) { finds[event.target.dataset.lfFind] = event.target.value; draw(); } });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (event.target.dataset?.lfFind && event.target.value) return;
      event.stopPropagation(); show(false); button.focus(); return;
    }
    const at = event.target.dataset?.lfTab;
    const step = { ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1 }[event.key];
    if (!at || (!step && !['Home','End'].includes(event.key))) return;
    event.preventDefault();
    const tabs = [...panel.querySelectorAll('[data-lf-tab]')], index = tabs.findIndex(b => b.dataset.lfTab === at);
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(index + step + tabs.length) % tabs.length];
    tab = next.dataset.lfTab; draw(); panel.querySelector(`[data-lf-tab="${tab}"]`)?.focus();
  });
  /* 点面板外面收起；按下和松开都在外面、没有拖动、没有选中文字、上面没有弹窗时才算，拖动封面墙不会把它关掉。 */
  let down = null;
  const outside = node => !panel.contains(node) && !button.contains(node);
  const onDown = event => { down = open && outside(event.target) ? { x:event.clientX, y:event.clientY } : null; };
  const onClick = event => {
    const start = down; down = null;
    if (!open || !start || !outside(event.target) || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    if (document.querySelector('dialog:modal') || String(getSelection?.() || '')) return;
    show(false);
  };
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('click', onClick, true);
  /* 面板盖在封面墙上面：滚轮只滚选项，不去缩放或平移后面的墙。 */
  panel.addEventListener('wheel', event => event.stopPropagation());
  for (const type of ['pointerdown', 'mousedown', 'dblclick']) panel.addEventListener(type, event => event.stopPropagation());
  panel.hidden = !open; panel.dataset.lfState = open ? 'open' : 'closed';
  if (open) { pod.classList.add('lf-open'); pod.closest('.main')?.classList.add('lf-open'); }
  draw();
  // 这些全局监听器经 games 回调持有整个结果区，切页时一并解绑
  return { update: draw, dispose() {
    resize.disconnect();
    removeEventListener('resize', fit);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('click', onClick, true);
  } };
}

/* 卡片和详情页上显示的类型、题材名称。limit 给了就只取最前面的几个（最贴切的排在前面）。 */
export function workTags(work, labels, locale, limit = Infinity) {
  const named = group => (work?.[group] || []).map(key => ({ group, key, name: labels?.[group]?.[key]?.[locale] || labels?.[group]?.[key]?.zh || key }));
  return [...named('genres'), ...named('themes')].slice(0, limit);
}
