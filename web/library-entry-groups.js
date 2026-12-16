/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 新版作品库的只读视图。入口键来自服务端，缺失时绝不按标题、目录或空值猜同一作品。
   canonicalId 只做显示和计数，详情、启动、单项设置仍收用户点到的真实 ID。 */
const opened = game => Math.max(game.lastPlayedAt || 0, game.lastLaunchedAt || 0);
const rank = (a, b) => (b.readingSessionCount || 0) - (a.readingSessionCount || 0)
  || opened(b) - opened(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function projectLibraryEntries(model) {
  const groups = new Map(), members = new Map(), games = [];
  for (const game of model.games) {
    if (game.hidden || game.removed) continue;
    const key = !game.isBook && typeof game.launchEntryKey === 'string' && game.launchEntryKey.trim() || game;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(game);
  }
  for (const list of groups.values()) {
    if (list.length === 1) { games.push(list[0]); continue; }
    list.sort(rank);
    const first = list[0], ids = list.map(game => game.id);
    for (const id of ids) members.set(id, ids);
    const aliases = new Set(list.flatMap(game => [game.title, ...(game.aliases || [])]));
    aliases.delete(first.title);
    games.push({
      ...first, aliases: [...aliases], librarySources: [...new Set(list.map(game => game.source || 'manual'))],
      lastPlayedAt: list.reduce((last, game) => Math.max(last, opened(game)), 0) || null
    });
  }
  const entryId = id => members.get(id)?.[0] ?? id;
  const memberIds = id => members.get(id)?.slice() || [id];

  /* 2026-12-16 (owner: 一个游戏有不同版本的时候……左侧这种作品可以下拉收回的抽屉 标注都是什么版本)：
     同一作品的几个入口（Steam、零售、汉化、恢复日文的原版……）在新版作品库里只占一行 / 一张卡，versions 按固定顺序列出各个入口。
     作品归属只认服务端给的 workId（services/game-detail.cjs workIdentity：手选的 VNDB、Steam、The Seed），没有就不合。
     代表项是最近打开过、还装着的那个版本：点作品就打开它，启动的也是它。各版本的记录、设置和统计仍归各自的 ID。 */
  const memberships = new Map((model.collections?.memberships || []).map(item => [item.gameId, item]));
  const seriesName = new Map((model.collections?.series || []).map(one => [one.id, String(one.recognitionKey || '').startsWith('work:') || one.kind === 'versions' ? one.name : '']));
  const works = new Map();
  for (const game of games) {
    const key = !game.isBook && typeof game.workId === 'string' && game.workId.trim();
    if (!key) continue;
    if (!works.has(key)) works.set(key, []);
    works.get(key).push(game);
  }
  const leads = new Map(), folded = new Map();
  for (const [key, list] of works) {
    if (list.length < 2) continue;
    list.sort(rank);
    const lead = [...list].sort((a, b) => Number(!!b.available) - Number(!!a.available) || opened(b) - opened(a) || rank(a, b))[0];
    const named = new Set(list.map(game => seriesName.get(memberships.get(game.id)?.seriesId) || ''));
    const counts = new Map();
    for (const game of list) counts.set(game.title, (counts.get(game.title) || 0) + 1);
    const title = named.size === 1 && [...named][0] || [...counts].sort((a, b) => b[1] - a[1])[0][0];
    const aliases = new Set(list.flatMap(game => [game.title, ...(game.aliases || [])]));
    aliases.delete(title);
    const sum = field => list.reduce((total, game) => total + (game[field] || 0), 0);
    const versions = list.map(game => ({ ...game, versionEdition: memberships.get(game.id)?.edition || '', versionLanguage: memberships.get(game.id)?.language || '' }));
    for (const game of list) leads.set(game.id, lead.id);
    folded.set(lead.id, {
      ...lead, title, aliases: [...aliases], versions, readingSeconds: sum('readingSeconds'), characters: sum('characters'), learnedWords: sum('learnedWords'),
      lastPlayedAt: list.reduce((last, game) => Math.max(last, game.lastPlayedAt || 0), 0) || null, workKey: key
    });
  }
  if (leads.size) {
    const kept = games.filter(game => !leads.has(game.id) || leads.get(game.id) === game.id).map(game => folded.get(game.id) || game);
    games.splice(0, games.length, ...kept);
  }
  const canonicalId = id => leads.get(entryId(id)) ?? entryId(id);
  const workOf = id => folded.get(canonicalId(id)) || null;

  /* 同一入口在系列里也只算一次，优先保留代表项所属的系列。原有系列关系原样留给旧库和编辑页。 */
  let collections = model.collections;
  if (collections && (members.size || games.length !== model.games.length)) {
    const visible = new Set(games.map(game => game.id)), byGame = new Map();
    for (const item of collections.memberships || []) {
      const gameId = canonicalId(item.gameId);
      if (visible.has(gameId) && (!byGame.has(gameId) || gameId === item.gameId)) byGame.set(gameId, { ...item, gameId });
    }
    const memberships = [...byGame.values()], counts = new Map();
    for (const item of memberships) {
      if (!counts.has(item.seriesId)) counts.set(item.seriesId, { count: 0, works: new Set() });
      const own = counts.get(item.seriesId);
      own.count++;
      own.works.add(item.work || item.gameId);
    }
    const series = (collections.series || []).map(one => {
      const own = counts.get(one.id), count = own?.count || 0, works = own?.works.size || 0;
      return { ...one, count, works, kind: works <= 1 && count > 1 ? 'versions' : 'series' };
    });
    collections = { ...collections, memberships, series };
  }
  // 只在同名条目并列时附上发行版，原标题仍可用于搜索。书籍的卷册由书架处理
  const titles = new Set(), repeated = new Set();
  for (const game of games) {
    if (game.isBook) continue;
    if (titles.has(game.title)) repeated.add(game.title);
    titles.add(game.title);
  }
  if (repeated.size) {
    const editions = new Map((collections?.memberships || []).map(m => [m.gameId, m.edition]));
    games.forEach((game, index) => {
      if (game.isBook || !repeated.has(game.title)) return;
      const edition = editions.get(game.id) || game.edition;
      if (edition) games[index] = { ...game, title: game.title + ' · ' + edition, aliases: [...(game.aliases || []), game.title] };
    });
  }
  return { model: { ...model, games, collections }, canonicalId, memberIds, entryId, workOf };
}

/* 版本名：先用 The Seed / 适配记下的发行版名，再用合集里给这个入口记的版本（library-dedupe.cjs 自动写的「Steam版 · 2003」或用户改的），
   再用扫描记下的版本号；都没有或重名时，按几个版本之间真正不同的地方起名：内容语言、来源、安装文件夹、转区启动。 */
const VERSION_WORDS = {
  zh: { steam: 'Steam 版', hd: 'HD 版', zh: '中文版', ja: '日文原版', restored: '恢复日文后的原版', local: '本地安装', manual: '手动添加', locale: '转区启动', direct: '直接启动', nth: n => `版本 ${n}` },
  en: { steam: 'Steam', hd: 'HD', zh: 'Chinese', ja: 'Japanese original', restored: 'Restored Japanese original', local: 'Local install', manual: 'Added by hand', locale: 'Japanese locale', direct: 'Default locale', nth: n => `Version ${n}` },
  ja: { steam: 'Steam 版', hd: 'HD 版', zh: '中国語版', ja: '日本語版', restored: '日本語に戻した原版', local: 'ローカル', manual: '手動で追加', locale: '日本語ロケール', direct: '通常起動', nth: n => `バージョン ${n}` }
};
/* library-dedupe.cjs 自动写进合集的几个词，按界面语言换说法；年份、版本号和用户自己写的原样显示 */
const DEDUPE_WORDS = { 'Steam版': 'steam', 'HD版': 'hd', '中文版': 'zh' };
const releaseName = (text, w) => {
  const clean = String(text || '').replace(/\bWindows\s*/g, '').replace(/^Steam(?:\s+\d+)?/, 'Steam').replace(/\s+/g, ' ').trim();
  return clean === 'Steam' ? w.steam : clean;
};
const editionName = (text, w) => String(text || '').split(' · ').map(part => DEDUPE_WORDS[part.trim()] ? w[DEDUPE_WORDS[part.trim()]] : part.trim()).filter(Boolean).join(' · ');
const folderOf = game => String(game.executable || '').split(/[\\/]+/).slice(-2, -1)[0] || '';
const DIMENSIONS = [
  (game, w) => game.restoredJapanese ? w.restored : w[game.contentLanguage || game.versionLanguage] || '',
  (game, w) => game.source === 'steam' ? w.steam : game.source === 'manual' ? w.manual : w.local,
  game => folderOf(game),
  (game, w) => game.localeMode === 'japanese' ? w.locale : w.direct
];
export function versionNames(versions, locale = 'zh') {
  const w = VERSION_WORDS[locale] || VERSION_WORDS.zh;
  /* library-dedupe.cjs 认不出区别时把安装文件夹名记成版本，那不算版本名：交给下面按语言、来源起名，文件夹名留到最后 */
  const names = versions.map(game => releaseName(game.release, w) || (game.versionEdition !== folderOf(game) && editionName(game.versionEdition, w)) || String(game.edition || '').trim());
  const clash = () => names.map((name, index) => !name || names.indexOf(name) !== index || names.lastIndexOf(name) !== index);
  for (const dimension of DIMENSIONS) {
    const need = clash();
    if (!need.some(Boolean)) break;
    const values = versions.map(game => dimension(game, w));
    if (new Set(values.filter((_, index) => need[index])).size < 2 && new Set(values).size < 2) continue;
    values.forEach((value, index) => { if (need[index] && value && !names[index].includes(value)) names[index] = names[index] ? names[index] + ' · ' + value : value; });
  }
  const left = clash();
  return names.map((name, index) => left[index] ? (name ? name + ' · ' : '') + w.nth(index + 1) : name);
}

/* 详情页启动下拉里的版本：这一项所在作品的各个版本，current 是正在看的那个，last 是作品默认打开的（最近玩过的）那个。只有一个版本时是空表 */
export function versionChoices(model, id, locale = 'zh') {
  const view = projectLibraryEntries(model), work = view.workOf(id);
  if (!work) return [];
  const names = versionNames(work.versions, locale), current = view.entryId(id);
  return work.versions.map((game, index) => ({ id: game.id, label: names[index], current: game.id === current, last: game.id === work.id && !!game.lastPlayedAt }));
}
