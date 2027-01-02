// SPDX-License-Identifier: GPL-3.0-or-later
/* 游戏库「管理」视图的数据部分：用哪个视图、侧栏按最近游玩分组、主区排序、系列合并成一张卡、按什么分组。
   这里只有纯函数，不碰 DOM，测试（validation/library-manage.test.cjs）直接调用；画面在 library-manage.js。
   2026-12-14 (owner: 我们现在的这个gal管理界面实在是太丑了 根本不好用 我觉得是时候默认用steam的形式来管理游戏了):
   左侧常驻侧栏 + 右侧最近货架和统一尺寸的封面网格成为默认视图。 */
import { gameFacets } from './library-filters.js';
import { KINDS, STATUS_KEYS, libraryStatusName, statusTypeOf } from './library-items.js';

export const LIBRARY_WALL_KEY = 'megulit-library-wall';
export const LIBRARY_VIEW_KEY = 'megulit-library-view';
/* manage 是新版作品库；另外三种（多轨道、无限墙、简单网格）是旧版游戏库的显示方式，存储键和取值不变 */
export const LIBRARY_VIEWS = ['manage', 'tracks', 'wall', 'list'];
export const OLD_VIEWS = ['tracks', 'wall', 'list'];
/* 2026-12-17 新版 / 旧版成了库主题「标准」「原创」（library-themes.js 选主题，存在 megulit-library-edition）。两边的状态各存各的：
   原创主题的显示方式照旧存在 megulit-library-view 和 megulit-library-wall 里，标准主题的存在 megulit-library-manage 里，换主题都不删 */

/* 原创主题用存过的那种显示方式，没存过的是它原来的默认无限墙。
   megulit-library-wall 是 1.0 时代的两档开关（on 无限墙 / off 列表），megulit-library-view 没有有效值时看它。 */
export function resolveOldView(get) {
  const view = get(LIBRARY_VIEW_KEY);
  if (OLD_VIEWS.includes(view)) return view;
  return get(LIBRARY_WALL_KEY) === 'off' ? 'list' : 'wall';
}

const DAY = 86400;
export const RECENT_DAYS = 7;
/* 侧栏按类型分组（主区选「按类型」时侧栏跟着按类型分）：[{ key: 'kind:gal', kind: 'gal', games }]，组里按名称 */
export function groupByKind(games, now = Date.now() / 1000, locale = 'zh') {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base', ignorePunctuation: true });
  const at = new Map();
  for (const game of games) { const key = gameFacets(game, now).kind[0]; if (!at.has(key)) at.set(key, []); at.get(key).push(game); }
  return KINDS.filter(key => at.has(key)).map(key => ({ key: 'kind:' + key, kind: key, games: at.get(key).sort((a, b) => collator.compare(a.title, b.title)) }));
}

/* 按最近游玩分组（侧栏和主区「按最近游玩」共用）：最近（7 天内）、今年的每个月（本月在前）、往年按年、还没玩过。
   key：recent / m:YYYY-MM / y:YYYY / never；组按时间从近到远排，组里按最后游玩从近到远，没玩过的按名字。 */
export function playGroup(lastPlayedAt, now = Date.now() / 1000) {
  if (!lastPlayedAt) return 'never';
  if (now - lastPlayedAt <= RECENT_DAYS * DAY) return 'recent';
  const at = new Date(lastPlayedAt * 1000), today = new Date(now * 1000);
  if (at.getFullYear() === today.getFullYear()) return 'm:' + at.getFullYear() + '-' + String(at.getMonth() + 1).padStart(2, '0');
  return 'y:' + at.getFullYear();
}
const groupRank = key => key === 'recent' ? Infinity : key === 'never' ? -Infinity : Number(key.slice(2).replace('-', '.'));
export const orderPlayGroups = keys => [...keys].sort((a, b) => groupRank(b) - groupRank(a));
export function groupByPlay(games, now = Date.now() / 1000, locale = 'zh') {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base', ignorePunctuation: true });
  const at = new Map();
  for (const game of games) { const key = playGroup(game.lastPlayedAt, now); if (!at.has(key)) at.set(key, []); at.get(key).push(game); }
  for (const list of at.values()) list.sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0) || collator.compare(a.title, b.title) || a.id.localeCompare(b.id));
  return orderPlayGroups([...at.keys()]).map(key => ({ key, games: at.get(key) }));
}
/* 组名：最近 / 「12 月」/「2025 年」/ 还没玩过；words 给 recent、never 和年份的写法 */
export function playGroupName(key, locale, words) {
  if (key === 'recent' || key === 'never') return words[key];
  if (key.startsWith('m:')) { const [year, month] = key.slice(2).split('-').map(Number); return locale === 'en' ? new Intl.DateTimeFormat('en', { month: 'long' }).format(new Date(year, month - 1, 15)) : `${month} 月`; }
  return words.year(Number(key.slice(2)));
}

/* 旧版左栏宽度只能落在栏线上：占 2–5 栏（12 栏网格），存在 prefs.span。现在按像素无极拖动（prefs.sideWidth），
   span 只用来迁移旧设置，并按新宽度换算回最近的档位一起存着，退回旧版本时宽度大致不变。 */
export const SIDE_SPANS = [2, 3, 4, 5];
export function snapSpan(offset, columnWidth, gutter) {
  const span = Math.round((offset + gutter / 2) / (columnWidth + gutter));
  return Math.max(SIDE_SPANS[0], Math.min(SIDE_SPANS.at(-1), span));
}
/* 像素宽度的上下限和键盘步长（Shift 加大）；和 library-manage.css 里 --lm-side-w 的 clamp 一致 */
/* pane：右栏至少留这么宽 */
export const SIDE_WIDTH = { min: 240, max: 640, pane: 400, step: 8, bigStep: 32 };
export const clampSideWidth = px => Math.round(Math.max(SIDE_WIDTH.min, Math.min(SIDE_WIDTH.max, px)));
/* 从存下的视图状态读左栏宽度：有像素值用像素值；只有旧档位时按内容区宽度换算（span / 12）；都读不出来返回 null，用默认宽度 */
export function savedSideWidth(saved, frameWidth) {
  const px = Number(saved?.sideWidth);
  if (saved?.sideWidth != null && Number.isFinite(px) && px > 0) return clampSideWidth(px);
  if (SIDE_SPANS.includes(saved?.span) && Number.isFinite(frameWidth) && frameWidth > 0) return clampSideWidth(frameWidth * saved.span / 12);
  return null;
}
/* 像素宽度对应的最近档位，存回 span 供旧版本读取 */
export const nearestSpan = (px, frameWidth) => snapSpan(px, frameWidth > 0 ? frameWidth / 12 : 160, 0);

/* 侧栏顶部的下拉：先是条目类型（统一库：Galgame / 乙女 / 小说 / 漫画），再是范围；单选，和筛选浮层（library-filters.js）叠加。
   值都取自 gameFacets，解释只有一处。书没有安装、适配，范围选这些时不在结果里。 */
/* games / books 是两大类（顶栏合并后旧的「书架」入口跳进来就是 books） */
export const SCOPES = ['all', 'games', 'gal', 'otome', 'books', 'novel', 'comic', 'video', 'installed', 'verified', 'playing', 'collections'];
export function scopePasses(game, scope, collected, now = Date.now() / 1000) {
  if (!scope || scope === 'all') return true;
  if (scope === 'games') return !game.isBook;
  if (scope === 'books') return !!game.isBook && !game.isVideo;
  if (KINDS.includes(scope)) return gameFacets(game, now).kind.includes(scope);
  if (game.isBook) return scope === 'playing' && gameFacets(game, now).play.includes('recent');
  if (game.versions?.length > 1 && ['installed', 'verified', 'collections'].includes(scope)) return game.versions.some(version => scopePasses(version, scope, collected, now));
  if (scope === 'installed') return !!game.available;
  if (scope === 'collections') return collected.has(game.id);
  const facets = gameFacets(game, now);
  if (scope === 'verified') return facets.adapt.includes('verified');
  if (scope === 'playing') return facets.play.includes('recent');
  return true;
}

/* 排序。名称按当前界面语言的排序规则（数字按大小）；数值类从大到小，没有值的排最后；同值按名称。
   added 用服务给的 addedOrder（加入游戏库的先后，services/store.cjs 的 rowid），没有就当 0。 */
export const SORTS = ['name', 'recent', 'time', 'added', 'year', 'chars', 'words'];
const sortValue = {
  recent: item => item.lastPlayedAt || 0,
  time: item => item.readingSeconds || 0,
  added: item => item.addedOrder || 0,
  year: item => item.year || 0,
  chars: item => item.characters || 0,
  words: item => item.learnedWords || 0
};
export function compareBy(mode, locale = 'zh') {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base', ignorePunctuation: true });
  const byName = (a, b) => collator.compare(a.title, b.title) || String(a.id).localeCompare(String(b.id));
  if (!sortValue[mode]) return byName;
  return (a, b) => sortValue[mode](b) - sortValue[mode](a) || byName(a, b);
}

/* 单独展示和按合集展开时用同一个入口，书的内部 id 不能交给游戏详情。 */
const singleEntry = game => ({ type: game.isBook ? 'book' : 'game', id: game.id, game, title: game.title, lastPlayedAt: game.lastPlayedAt || null,
  readingSeconds: game.readingSeconds || 0, characters: game.characters || 0, learnedWords: game.learnedWords || 0, addedOrder: game.addedOrder || 0,
  year: game.work?.year || 0, engine: game.engine || '', available: !!game.available });

/* 网格里的一项：一部游戏，或者一个合集（系列 / 同一作品的几个版本）合成的一张卡。
   合集只收当前结果里的成员；只剩一部时就按单作显示。排序用的数值：合集取成员里最近的游玩、合计的时长字数等。 */
export function gridEntries(games, collections, mode = 'name', locale = 'zh', merge = true) {
  const state = collections || { series: [], memberships: [] };
  const byId = new Map(games.map(game => [game.id, game]));
  const entries = [], taken = new Set();
  if (merge) for (const series of state.series || []) {
    const members = (state.memberships || []).filter(m => m.seriesId === series.id && byId.has(m.gameId) && !taken.has(m.gameId)).map(m => byId.get(m.gameId));
    if (members.length < 2) continue;
    members.forEach(game => taken.add(game.id));
    const sum = key => members.reduce((n, game) => n + (game[key] || 0), 0);
    const works = new Set((state.memberships || []).filter(m => m.seriesId === series.id && byId.has(m.gameId)).map(m => m.work || m.gameId)).size;
    entries.push({ type: 'series', id: 'series:' + series.id, series, games: members, title: series.name, versions: series.kind === 'versions' || works === 1,
      works, lastPlayedAt: Math.max(0, ...members.map(game => game.lastPlayedAt || 0)) || null, readingSeconds: sum('readingSeconds'), characters: sum('characters'),
      learnedWords: sum('learnedWords'), addedOrder: Math.max(0, ...members.map(game => game.addedOrder || 0)),
      year: Math.min(...members.map(game => game.work?.year || Infinity)) === Infinity ? 0 : Math.min(...members.map(game => game.work?.year || Infinity)),
      engine: members.find(game => game.engine)?.engine || '', available: members.some(game => game.available) });
  }
  for (const game of games) if (!taken.has(game.id)) entries.push(singleEntry(game));
  return entries.sort(compareBy(mode, locale));
}

/* 主区分组：none 不分组；status 按标记的状态，没设状态的放最后；play 按最近游玩（同侧栏）；engine 按引擎（没有引擎的放最后）；series 按合集，每个合集一节，不在合集里的放最后。
   series 分组时合集按成员展开（每部单独一张卡），别的分组里合集仍是一张卡。 */
export const GROUPINGS = ['none', 'status', 'play', 'kind', 'engine', 'series'];
export function groupEntries(entries, grouping, { now = Date.now() / 1000, locale = 'zh', collections = null, games = [] } = {}) {
  if (grouping === 'status') {
    const at = new Map(), statusOf = entry => (entry.games || [entry.game]).find(game => STATUS_KEYS.includes(game?.libraryStatus))?.libraryStatus || 'unmarked';
    for (const entry of entries) { const key = statusOf(entry); if (!at.has(key)) at.set(key, []); at.get(key).push(entry); }
    /* 名字跟着这一组是游戏还是书：全是游戏写「在玩」，全是书写「在读」，混着写「进行中」 */
    const type = statusTypeOf(entries.flatMap(entry => entry.games || [entry.game]));
    return [...STATUS_KEYS, 'unmarked'].filter(key => at.has(key)).map(key => ({ key: 'status:' + key, label: libraryStatusName(key, locale, type), entries: at.get(key) }));
  }
  if (grouping === 'play') {
    const at = new Map();
    for (const entry of entries) { const key = playGroup(entry.lastPlayedAt, now); if (!at.has(key)) at.set(key, []); at.get(key).push(entry); }
    return orderPlayGroups([...at.keys()]).map(key => ({ key, entries: at.get(key) }));
  }
  /* 按类型：Galgame / 乙女 / 小说 / 漫画（合集卡按第一部的类型） */
  if (grouping === 'kind') {
    const at = new Map();
    for (const entry of entries) { const key = gameFacets(entry.game || entry.games[0], now).kind[0]; if (!at.has(key)) at.set(key, []); at.get(key).push(entry); }
    return KINDS.filter(key => at.has(key)).map(key => ({ key: 'kind:' + key, kind: key, entries: at.get(key) }));
  }
  if (grouping === 'engine') {
    const at = new Map();
    for (const entry of entries) { const key = entry.engine || ''; if (!at.has(key)) at.set(key, []); at.get(key).push(entry); }
    const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base', ignorePunctuation: true });
    return [...at.keys()].sort((a, b) => (a === '') - (b === '') || collator.compare(a, b)).map(key => ({ key, label: key, entries: at.get(key) }));
  }
  if (grouping === 'series') {
    const state = collections || { series: [], memberships: [] };
    const flat = entries.flatMap(entry => entry.type === 'series' ? entry.games.map(singleEntry) : [entry]);
    const order = new Map(flat.map((entry, index) => [entry.id, index]));
    const groups = [], placed = new Set();
    for (const series of state.series || []) {
      const ids = (state.memberships || []).filter(m => m.seriesId === series.id).map(m => m.gameId).filter(id => order.has(id) && !placed.has(id));
      if (!ids.length) continue;
      ids.forEach(id => placed.add(id));
      groups.push({ key: 'series:' + series.id, label: series.name, entries: ids.sort((a, b) => order.get(a) - order.get(b)).map(id => flat[order.get(id)]) });
    }
    const loose = flat.filter(entry => !placed.has(entry.id));
    if (loose.length) groups.push({ key: 'loose', entries: loose });
    return groups;
  }
  return [{ key: 'all', entries }];
}

/* 封面大小滑块：每档是封面的最小宽度（px，4 的倍数）。网格用 auto-fill + 1fr，左右边都落在主区的栏线上。 */
export const COVER_SIZES = [128, 152, 176, 208, 248];
export const clampCoverSize = value => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(COVER_SIZES.length - 1, n)) : 2;
};
